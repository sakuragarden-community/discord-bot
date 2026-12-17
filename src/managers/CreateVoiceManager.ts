import "reflect-metadata";
import {
    ChannelType,
    Guild,
    GuildBasedChannel,
    GuildMember,
    LabelBuilder,
    ModalBuilder,
    ModalSubmitInteraction,
    OverwriteType,
    PermissionFlagsBits,
    StringSelectMenuBuilder,
    VoiceChannel,
} from 'discord.js';
import { autoInjectable } from 'tsyringe';
import { SettingsManager } from './SettingsManager';
import { MemberVoiceChannel, MemberVoiceChannelManager, MemberVoiceChannelType } from './MemberVoiceChannelManager';
import { MemberVoiceChannelAudience } from './MemberVoiceChannelAudienceManager';
import { CreateAudienceManager, SELECT_MAX_OPTIONS } from './CreateAudienceManager';

/** Custom ID dei pulsanti pubblicati nel canale createVoice (vedi setup/messages.json). */
export const CREATE_VOICE_MODAL_BUTTON_ID = 'create-voice-modal-button';
export const CREATE_VOICE_EDIT_BUTTON_ID = 'create-voice-edit-button';
export const CREATE_VOICE_MODAL_ID = 'create-voice-modal';
/** Prefisso del custom ID della modale di modifica, seguito dall'ID della stanza sulle API. */
export const CREATE_VOICE_EDIT_MODAL_PREFIX = 'create-voice-edit-modal:';
export const CREATE_VOICE_TYPE_INPUT_ID = 'create-voice-type';
export const CREATE_VOICE_LIMIT_INPUT_ID = 'create-voice-limit';
export const CREATE_VOICE_AUDIENCE_INPUT_ID = 'create-voice-audience';

/** Valore dell'opzione "Tutti" della select del pubblico: stanza aperta a tutta la community. */
export const VOICE_AUDIENCE_ALL_VALUE = 'all';

/** Numero massimo e minimo di persone selezionabile, e valore preselezionato alla creazione. */
export const VOICE_MAX_USERS = 12;
export const VOICE_MIN_USERS = 2;
export const VOICE_DEFAULT_USERS = 6;

/** Tempo entro cui qualcuno deve entrare in una stanza appena creata, altrimenti viene eliminata. */
export const VOICE_EMPTY_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Tipi di stanza: il valore è quello inviato dalla select, il tipo quello salvato sulle API, l'emoji compare nel nome
 * della stanza.
 */
export const VOICE_TYPES = [
    { value: 'chill', type: 'CHILL', label: 'Chill', emoji: '☕' },
    { value: 'nsfw', type: 'NSFW', label: '18+', emoji: '🔞' },
    { value: 'focus', type: 'FOCUS', label: 'Focus', emoji: '⚡' },
] as const satisfies readonly { value: string; type: MemberVoiceChannelType; label: string; emoji: string }[];

export type VoiceType = typeof VOICE_TYPES[number];

/** Stanza registrata sulle API, con il canale Discord corrispondente. */
export interface VoiceRoom {
    record: MemberVoiceChannel;
    channel: VoiceChannel;
}

/** Valori scelti nella modale di creazione o modifica. */
export interface VoiceRoomSettings {
    type: VoiceType;
    userLimit: number;
    /** Pubblico scelto, `null` per "Tutti". */
    audience: MemberVoiceChannelAudience | null;
}

/** Valori preselezionati nella modale. */
interface VoiceModalOptions {
    customId: string;
    title: string;
    /** Pubblici del membro, proposti dopo "Tutti". */
    audiences: MemberVoiceChannelAudience[];
    type?: MemberVoiceChannelType;
    userLimit?: number;
    audienceId?: number | null;
}

/**
 * Gestione delle stanze vocali create dal pulsante del canale createVoice. Le stanze sono registrate sulle API (vedi
 * {@link MemberVoiceChannelManager}), da cui si ritrovano per autore o per canale.
 */
@autoInjectable()
export class CreateVoiceManager {

    public constructor(
        protected settingsManager?: SettingsManager,
        protected memberVoiceChannelManager?: MemberVoiceChannelManager,
        protected createAudienceManager?: CreateAudienceManager,
    ) {}

    /** Nome della stanza, nel formato `》<emoji>・Stanza di <nome nel server>`. */
    public buildVoiceRoomName(type: VoiceType, displayName: string): string {
        return `》${type.emoji}・Stanza di ${displayName}`;
    }

    public findVoiceType(type: MemberVoiceChannelType): VoiceType {
        return VOICE_TYPES.find((voiceType) => voiceType.type === type) ?? VOICE_TYPES[0];
    }

    /** Recupera l'ID della categoria delle vocali dalla configurazione `create_voice/channels/category`. */
    public async fetchVoicesCategoryId(): Promise<string> {
        const categoryId = await this.settingsManager!.getVoicesCategoryId();
        if (!categoryId) {
            throw new Error("configurazione 'create_voice/channels/category' non definita");
        }
        return categoryId;
    }

    /**
     * Stanza registrata sulle API a cui corrisponde il canale, `null` se non è una stanza creata dal pulsante. Solo i
     * canali vocali della categoria delle vocali vengono cercati sulle API.
     */
    public async findVoiceRoom(channel: GuildBasedChannel, categoryId: string): Promise<MemberVoiceChannel | null> {
        if (channel.type !== ChannelType.GuildVoice || channel.parentId !== categoryId) return null;
        return this.memberVoiceChannelManager!.findByChannelId(channel.id);
    }

    /**
     * Stanze dell'utente, dalla più recente. I record il cui canale non esiste più (es. eliminato a mano mentre il bot
     * era offline) vengono rimossi dalle API.
     */
    public async findOwnedVoiceRooms(guild: Guild, userId: string): Promise<VoiceRoom[]> {
        const records = await this.memberVoiceChannelManager!.listAll({ memberDiscordId: userId, sort: 'createdAt,desc' });

        const rooms: VoiceRoom[] = [];
        for (const record of records) {
            const channel = guild.channels.cache.get(record.discordChannelId);
            if (channel?.type === ChannelType.GuildVoice) {
                rooms.push({ record, channel });
            } else {
                await this.memberVoiceChannelManager!.delete(record.id);
            }
        }
        return rooms;
    }

    /** Stanze vuote dell'utente. */
    public async findEmptyVoiceRooms(guild: Guild, userId: string): Promise<VoiceChannel[]> {
        return (await this.findOwnedVoiceRooms(guild, userId))
            .filter(({ channel }) => channel.members.size === 0)
            .map(({ channel }) => channel);
    }

    /** Messaggio di errore per chi prova a creare una stanza avendone già una vuota. */
    public emptyVoiceRoomError(room: VoiceChannel): string {
        return `❌ Hai già creato una stanza vocale ancora vuota: ${room}\nEntra in quella stanza oppure attendi che venga eliminata prima di crearne un'altra.`;
    }

    /** Elimina la stanza se è ancora presente e vuota, insieme al suo record sulle API. */
    public async deleteVoiceRoomIfEmpty(room: VoiceChannel): Promise<void> {
        const current = room.guild.channels.cache.get(room.id);
        if (current?.type === ChannelType.GuildVoice && current.members.size > 0) return;

        await current?.delete('Stanza vocale vuota');
        await this.deleteVoiceRoomRecord(room.id);
    }

    /** Elimina dalle API il record della stanza, se esiste. */
    public async deleteVoiceRoomRecord(channelId: string): Promise<void> {
        const record = await this.memberVoiceChannelManager!.findByChannelId(channelId);
        if (record) {
            await this.memberVoiceChannelManager!.delete(record.id);
        }
    }

    /** Modale di creazione e modifica: tipo, numero massimo di persone e pubblico ("Tutti", poi i pubblici del membro). */
    public buildVoiceModal(options: VoiceModalOptions): ModalBuilder {
        const selectedType = options.type ?? VOICE_TYPES[0].type;
        const type = new StringSelectMenuBuilder()
            .setCustomId(CREATE_VOICE_TYPE_INPUT_ID)
            .setRequired(true)
            .addOptions(VOICE_TYPES.map(({ value, type, label, emoji }) => ({ value, label, emoji, default: type === selectedType })));

        // Da VOICE_MAX_USERS a scendere fino a VOICE_MIN_USERS
        const selectedLimit = options.userLimit ?? VOICE_DEFAULT_USERS;
        const limits = Array.from({ length: VOICE_MAX_USERS - VOICE_MIN_USERS + 1 }, (_, i) => VOICE_MAX_USERS - i);
        const limit = new StringSelectMenuBuilder()
            .setCustomId(CREATE_VOICE_LIMIT_INPUT_ID)
            .setRequired(true)
            .addOptions(limits.map((value) => ({
                value: String(value),
                label: String(value),
                default: value === selectedLimit,
            })));

        // "Tutti" occupa una delle opzioni della select
        if (options.audiences.length > SELECT_MAX_OPTIONS - 1) {
            console.warn(`[CreateVoiceManager] ${options.audiences.length} pubblici, mostrati solo i primi ${SELECT_MAX_OPTIONS - 1}.`);
        }
        const selectedAudience = options.audienceId ?? null;
        const audience = new StringSelectMenuBuilder()
            .setCustomId(CREATE_VOICE_AUDIENCE_INPUT_ID)
            .setRequired(true)
            .addOptions(
                {
                    value: VOICE_AUDIENCE_ALL_VALUE,
                    label: 'Tutti',
                    description: 'Chiunque nella community può entrare',
                    emoji: '🌐',
                    default: selectedAudience === null,
                },
                ...this.createAudienceManager!.audienceOptions(options.audiences, selectedAudience, SELECT_MAX_OPTIONS - 1),
            );

        return new ModalBuilder()
            .setCustomId(options.customId)
            .setTitle(options.title)
            .addLabelComponents(
                new LabelBuilder()
                    .setLabel('Seleziona il tipo di vocale')
                    .setStringSelectMenuComponent(type),
                new LabelBuilder()
                    .setLabel('Numero massimo di persone')
                    .setStringSelectMenuComponent(limit),
                new LabelBuilder()
                    .setLabel('Pubblico')
                    .setDescription('Chi può entrare nella vocale: crea i tuoi pubblici con "Crea Pubblico"')
                    .setStringSelectMenuComponent(audience),
            );
    }

    /**
     * Legge i valori della modale. Il pubblico deve essere fra quelli del membro: le API lo verificano comunque, ma così
     * l'errore arriva prima di creare o modificare il canale.
     */
    public readVoiceModal(interaction: ModalSubmitInteraction, audiences: MemberVoiceChannelAudience[]): VoiceRoomSettings {
        const [typeValue] = interaction.fields.getStringSelectValues(CREATE_VOICE_TYPE_INPUT_ID);
        const [limitValue] = interaction.fields.getStringSelectValues(CREATE_VOICE_LIMIT_INPUT_ID);
        const [audienceValue] = interaction.fields.getStringSelectValues(CREATE_VOICE_AUDIENCE_INPUT_ID);

        const type = VOICE_TYPES.find(({ value }) => value === typeValue);
        if (!type) {
            throw new Error(`tipo di stanza "${typeValue}" non valido`);
        }

        const userLimit = Number(limitValue);
        if (!Number.isInteger(userLimit) || userLimit < VOICE_MIN_USERS || userLimit > VOICE_MAX_USERS) {
            throw new Error(`numero massimo di persone "${limitValue}" non valido`);
        }

        let audience: MemberVoiceChannelAudience | null = null;
        if (audienceValue && audienceValue !== VOICE_AUDIENCE_ALL_VALUE) {
            audience = audiences.find(({ id }) => String(id) === audienceValue) ?? null;
            if (!audience) {
                throw new Error(`pubblico "${audienceValue}" non trovato fra quelli del membro`);
            }
        }

        return { type, userLimit, audience };
    }

    /**
     * Overwrite dei permessi della stanza. Passando degli overwrite la stanza non eredita quelli della categoria, che
     * vanno quindi copiati; chi crea la stanza e il bot possono sempre entrare.
     *
     * Con un pubblico nessun ruolo, `@everyone` compreso, consente di entrare: lo consentono solo gli overwrite dei
     * membri del pubblico, che su Discord prevalgono su quelli dei ruoli.
     */
    public buildPermissionOverwrites(guild: Guild, categoryId: string, ownerId: string, audienceMembers: GuildMember[] | null) {
        const connect = PermissionFlagsBits.Connect;
        const overwrites = new Map<string, { id: string; type: OverwriteType; allow: bigint; deny: bigint }>();

        const category = guild.channels.cache.get(categoryId);
        if (category && 'permissionOverwrites' in category) {
            for (const overwrite of category.permissionOverwrites.cache.values()) {
                overwrites.set(overwrite.id, {
                    id: overwrite.id,
                    type: overwrite.type,
                    allow: overwrite.allow.bitfield,
                    deny: overwrite.deny.bitfield,
                });
            }
        }

        const allowConnect = (id: string) => {
            const overwrite = overwrites.get(id) ?? { id, type: OverwriteType.Member, allow: BigInt(0), deny: BigInt(0) };
            overwrite.allow |= connect;
            overwrite.deny &= ~connect;
            overwrites.set(id, overwrite);
        };

        if (audienceMembers) {
            const everyoneId = guild.roles.everyone.id;
            if (!overwrites.has(everyoneId)) {
                overwrites.set(everyoneId, { id: everyoneId, type: OverwriteType.Role, allow: BigInt(0), deny: BigInt(0) });
            }
            for (const overwrite of overwrites.values()) {
                overwrite.allow &= ~connect;
                overwrite.deny |= connect;
            }
            for (const member of audienceMembers) {
                allowConnect(member.id);
            }
        }

        allowConnect(ownerId);
        if (guild.members.me) {
            allowConnect(guild.members.me.id);
        }

        return [...overwrites.values()];
    }

    /**
     * Riapplica i permessi di accesso alle stanze del creatore del pubblico che lo usano, dopo che i suoi membri sono
     * cambiati. Ritorna il numero di stanze aggiornate.
     */
    public async refreshAudienceRooms(guild: Guild, audience: MemberVoiceChannelAudience, members: GuildMember[]): Promise<number> {
        const rooms = (await this.findOwnedVoiceRooms(guild, audience.memberDiscordId))
            .filter(({ record }) => record.audienceId === audience.id);
        if (rooms.length === 0) return 0;

        const categoryId = await this.fetchVoicesCategoryId();
        for (const { channel } of rooms) {
            await channel.permissionOverwrites.set(
                this.buildPermissionOverwrites(guild, categoryId, audience.memberDiscordId, members),
                'Pubblico della stanza vocale modificato',
            );
        }
        return rooms.length;
    }

    /** Messaggio per gli username del pubblico che non corrispondono a nessun membro del server. */
    public missingMembersNotice(missing: string[]): string {
        return missing.length === 0
            ? ''
            : `\n⚠️ Questi membri del pubblico non sono stati trovati nel server e non potranno entrare: ${this.createAudienceManager!.formatUsernames(missing)}`;
    }
}
