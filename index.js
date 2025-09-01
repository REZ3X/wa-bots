import {
    default as makeWASocket,
    DisconnectReason,
    useMultiFileAuthState,
    downloadMediaMessage,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore,
    Browsers
} from '@whiskeysockets/baileys'
import qrTerminal from 'qrcode-terminal'
import pino from 'pino'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import { StickerHandler } from './src/handlers/stickerHandler.js'
import { ImageHandler } from './src/handlers/imageHandler.js'
import { GifHandler } from './src/handlers/gifHandler.js'
import { GroupHandler } from './src/handlers/groupHandler.js'
import { SystemHandler } from './src/handlers/systemHandler.js'
import { BOT_CONFIG } from './src/config/constants.js'
import logger from './src/utils/logger.js'
import { MessageHelper, FileHelper } from './src/utils/helpers.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

class WhatsAppBot {
    constructor() {
        this.sock = null
        this.logger = logger
        this.stickerHandler = new StickerHandler()
        this.imageHandler = new ImageHandler()
        this.gifHandler = new GifHandler()
        this.groupHandler = null 
        this.systemHandler = null
        this.sessionDir = join(__dirname, BOT_CONFIG.SESSION_DIR)
        this.connectionRetries = 0
        this.maxRetries = 5
        this.retryDelay = 5000
        this.isConnecting = false
        this.startTime = Date.now() 

        FileHelper.ensureDir(this.sessionDir)
        FileHelper.ensureDir(join(__dirname, BOT_CONFIG.TEMP_DIR))
        FileHelper.ensureDir(join(__dirname, BOT_CONFIG.LOGS_DIR))
    }

    async start() {
        try {
            console.log('🚀 Starting WhatsApp Bot...')
            await this.connectToWhatsApp()
        } catch (error) {
            this.logger.error('Failed to start bot:', error)
            process.exit(1)
        }
    }

    async connectToWhatsApp() {
        if (this.isConnecting) {
            console.log('⏳ Connection already in progress...')
            return
        }

        this.isConnecting = true

        try {
            const { state, saveCreds } = await useMultiFileAuthState(this.sessionDir)
            const { version, isLatest } = await fetchLatestBaileysVersion()

            console.log(`📱 Using WA v${version.join('.')}, isLatest: ${isLatest}`)

            this.sock = makeWASocket({
                version,
                logger: pino({ level: 'fatal' }),
                printQRInTerminal: false,
                auth: {
                    creds: state.creds,
                    keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'fatal' })),
                },
                browser: Browsers.ubuntu('Chrome'),
                generateHighQualityLinkPreview: false,
                syncFullHistory: false,
                markOnlineOnConnect: true,
                connectTimeoutMs: 60_000,
                defaultQueryTimeoutMs: 0,
                keepAliveIntervalMs: 30_000,
                emitOwnEvents: false,
                fireInitQueries: true,
                receivedPendingNotifications: false,
                shouldIgnoreJid: () => false, 
                shouldSyncHistoryMessage: () => false,
                retryRequestDelayMs: 250,
                maxMsgRetryCount: 5,
                transactionOpts: {
                    maxCommitRetries: 10,
                    delayBetweenTriesMs: 3000
                },
                getMessage: async (key) => {
                    return undefined
                }
            })

            this.bindSocketEvents()
            this.sock.ev.on('creds.update', saveCreds)

        } catch (error) {
            this.logger.error('Error during connection setup:', error)
            this.isConnecting = false
            await this.handleReconnection()
        }
    }

    bindSocketEvents() {
        this.sock.ev.on('connection.update', this.handleConnectionUpdate.bind(this))
        this.sock.ev.on('messages.upsert', this.handleMessages.bind(this))

        this.sock.ev.on('messages.update', (messageUpdate) => {
            console.log('📝 Message update:', messageUpdate)
        })

        this.sock.ev.on('message-receipt.update', (update) => {
            console.log('📬 Receipt update:', update)
        })

        this.sock.ev.on('presence.update', (presence) => {
            console.log('👁️ Presence update:', presence.id, presence.presences)
        })

        this.sock.ev.on('groups.update', (groups) => {
            console.log('👥 Groups update:', groups)
        })

        this.sock.ev.on('group-participants.update', (participants) => {
            console.log('👤 Group participants update:', participants)
        })

        if (BOT_CONFIG.AUTO_REJECT_CALLS) {
            this.sock.ev.on('call', this.handleCall.bind(this))
        }

        this.sock.ws.on('error', (error) => {
            console.log('🔌 WebSocket error:', error.message)
        })

        this.sock.ws.on('close', (code, reason) => {
            console.log(`🔌 WebSocket closed: ${code} ${reason?.toString()}`)
        })

        this.sock.ws.on('open', () => {
            console.log('🔌 WebSocket opened')
        })
    }

    async handleConnectionUpdate(update) {
        const { connection, lastDisconnect, qr, receivedPendingNotifications } = update

        if (qr) {
            console.log('📱 Scan QR Code below:')
            qrTerminal.generate(qr, { small: true })
            console.log('⏰ QR Code expires in 20 seconds. Please scan quickly!')
            console.log('💡 Make sure to remove any existing linked devices on your phone first!')
        }

        if (connection === 'close') {
            this.isConnecting = false
            const statusCode = lastDisconnect?.error?.output?.statusCode
            const reason = lastDisconnect?.error?.message || 'Unknown'

            console.log(`🔌 Connection closed: ${statusCode} - ${reason}`)

            switch (statusCode) {
                case DisconnectReason.badSession:
                    console.log('❌ Bad session file. Deleting and restarting...')
                    this.cleanSession()
                    setTimeout(() => this.connectToWhatsApp(), 3000)
                    break

                case DisconnectReason.connectionClosed:
                case DisconnectReason.connectionLost:
                case DisconnectReason.connectionReplaced:
                case DisconnectReason.timedOut:
                    console.log('🔄 Connection issue. Attempting to reconnect...')
                    await this.handleReconnection()
                    break

                case DisconnectReason.loggedOut:
                    console.log('📱 Device logged out. Please delete auth_info_baileys folder and restart.')
                    this.cleanSession()
                    process.exit(0)
                    break

                case DisconnectReason.restartRequired:
                case 515: 
                    console.log('🔄 Restart required. Cleaning session and reconnecting...')
                    this.cleanSession()
                    setTimeout(() => this.connectToWhatsApp(), 5000)
                    break

                default:
                    console.log('🔄 Unknown disconnection. Attempting to reconnect...')
                    await this.handleReconnection()
                    break
            }
        }
        else if (connection === 'connecting') {
            console.log('🔄 Connecting to WhatsApp...')
        }
        else if (connection === 'open') {
            console.log('✅ WhatsApp Bot Connected Successfully!')
            this.connectionRetries = 0
            this.isConnecting = false

            this.groupHandler = new GroupHandler(this.sock)
            this.systemHandler = new SystemHandler(this.sock, this.startTime)

            try {
                const botNumber = this.sock.user?.id
                if (botNumber) {
                    console.log(`🤖 Bot Number: ${botNumber.replace('@s.whatsapp.net', '')}`)
                    console.log('📱 Bot is ready to receive messages!')
                    console.log('💬 Send /help to test the bot')

                    setTimeout(async () => {
                        try {
                            await this.sendMessage(botNumber, '✅ Bot is online and ready! Send /help for commands.')
                            console.log('✅ Test message sent to bot number')
                        } catch (error) {
                            console.log('⚠️ Could not send test message (this is normal)')
                        }
                    }, 2000)
                }
            } catch (error) {
                this.logger.error('Error getting bot info:', error)
            }
        }

        if (receivedPendingNotifications) {
            console.log('📬 Received pending notifications - bot should now receive messages')
        }
    }

    async handleReconnection() {
        if (this.connectionRetries >= this.maxRetries) {
            console.log('❌ Max reconnection attempts reached.')
            console.log('💡 Try deleting auth_info_baileys folder and restarting')
            process.exit(1)
        }

        this.connectionRetries++
        const delay = Math.min(this.retryDelay * this.connectionRetries, 30000)

        console.log(`⏳ Reconnecting in ${delay / 1000} seconds... (${this.connectionRetries}/${this.maxRetries})`)

        setTimeout(() => {
            this.connectToWhatsApp()
        }, delay)
    }

    cleanSession() {
        try {
            if (fs.existsSync(this.sessionDir)) {
                fs.rmSync(this.sessionDir, { recursive: true, force: true })
                console.log('🗑️ Session folder cleaned')
            }
        } catch (error) {
            this.logger.error('Error cleaning session:', error)
        }
    }

    async handleMessages(m) {
        try {
            console.log('📩 Received message batch:', m.messages.length)

            for (const message of m.messages) {
                if (!message || message.key.fromMe) {
                    console.log('⏭️ Skipping own message or empty message')
                    continue
                }

                if (this.systemHandler) {
                    this.systemHandler.incrementProcessedMessages()
                }

                console.log('📨 Processing message from:', message.key.remoteJid)
                console.log('📝 Message type:', Object.keys(message.message || {}))

                const messageInfo = this.extractMessageInfo(message)
                if (!messageInfo) {
                    console.log('⚠️ Could not extract message info')
                    continue
                }

                console.log('💬 Message text:', messageInfo.text)

                const timeoutPromise = new Promise((_, reject) => {
                    setTimeout(() => reject(new Error('Message processing timeout')), 30000)
                })

                try {
                    await Promise.race([
                        this.processCommand(messageInfo),
                        timeoutPromise
                    ])
                } catch (error) {
                    console.log('❌ Error processing individual message:', error.message)
                    if (this.systemHandler) {
                        this.systemHandler.incrementErrors()
                    }
                }
            }

        } catch (error) {
            this.logger.error('Error handling messages:', error)
            if (this.systemHandler) {
                this.systemHandler.incrementErrors()
            }
        }
    }

    extractMessageInfo(message) {
        const remoteJid = message.key.remoteJid
        const messageContent = message.message

        if (!messageContent) {
            console.log('⚠️ No message content found')
            return null
        }

        const actualMessage = MessageHelper.getMessageContent(messageContent)
        const text = MessageHelper.extractText(messageContent)
        const quotedMessage = MessageHelper.getQuotedMessageAdvanced(messageContent)
        const contextInfo = MessageHelper.getContextInfo(messageContent)

        console.log('📄 Extracted text:', text)
        console.log('📦 Actual message keys:', Object.keys(actualMessage))
        console.log('🔗 Has context info:', !!contextInfo)
        console.log('📝 Has quoted message:', !!quotedMessage)

        if (messageContent.ephemeralMessage) {
            console.log('⏰ Ephemeral message detected')
            const ephMsg = messageContent.ephemeralMessage.message
            console.log('⏰ Ephemeral message keys:', Object.keys(ephMsg))

            if (ephMsg.extendedTextMessage) {
                console.log('📝 Extended text in ephemeral:', ephMsg.extendedTextMessage.text)
                if (ephMsg.extendedTextMessage.contextInfo) {
                    console.log('🔗 Context info in ephemeral:', Object.keys(ephMsg.extendedTextMessage.contextInfo))
                    if (ephMsg.extendedTextMessage.contextInfo.quotedMessage) {
                        console.log('📄 Quoted in ephemeral context:', Object.keys(ephMsg.extendedTextMessage.contextInfo.quotedMessage))
                    }
                }
            }
        }

        if (contextInfo) {
            console.log('🔍 Context info keys:', Object.keys(contextInfo))
            if (contextInfo.quotedMessage) {
                console.log('📄 Quoted message keys:', Object.keys(contextInfo.quotedMessage))
            }
        }

        return {
            remoteJid,
            message,
            text: text.toLowerCase().trim(),
            quotedMessage,
            messageContent,
            actualMessage,
            contextInfo
        }
    }

async processCommand({ remoteJid, message, text, quotedMessage, messageContent }) {
    try {
        console.log('🔍 Processing command:', text)

        const command = text.split(' ')[0]
        const args = text.split(' ').slice(1)

        const isCommand = command.startsWith('/')
        if (isCommand && this.systemHandler) {
            this.systemHandler.incrementProcessedCommands()
        }

        if (BOT_CONFIG.COMMANDS.STICKER.includes(command)) {
            console.log('🎯 Sticker command detected')
            await this.handleStickerCommand(remoteJid, message, quotedMessage)
        }
        else if (BOT_CONFIG.COMMANDS.TO_IMAGE.includes(command)) {
            console.log('🎯 ToImage command detected')
            await this.handleToImageCommand(remoteJid, message, quotedMessage)
        }
        else if (BOT_CONFIG.COMMANDS.TO_IMAGE_HD.includes(command)) {
            console.log('🎯 ToImageHD command detected')
            await this.handleToImageHDCommand(remoteJid, message, quotedMessage)
        }
        else if (BOT_CONFIG.COMMANDS.TO_IMAGE_ORIGINAL.includes(command)) {
            console.log('🎯 ToImageOriginal command detected')
            await this.handleToImageOriginalCommand(remoteJid, message, quotedMessage)
        }
        else if (BOT_CONFIG.COMMANDS.TO_GIF.includes(command)) {
            console.log('🎯 ToGIF command detected')
            await this.handleToGifCommand(remoteJid, message, quotedMessage)
        }
        else if (BOT_CONFIG.COMMANDS.TAG_ALL.includes(command)) {
            console.log('🎯 TagAll command detected')
            await this.handleTagAllCommand(remoteJid, message, args)
        }
        else if (BOT_CONFIG.COMMANDS.STATS.includes(command)) {
            console.log('🎯 Stats command detected')
            await this.handleStatsCommand(remoteJid)
        }
        else if (BOT_CONFIG.COMMANDS.TEST.includes(command)) {
            console.log('🎯 Test command detected')
            await this.handleTestCommand(remoteJid, message)
        }
        else if (BOT_CONFIG.COMMANDS.HELP.includes(command)) {
            console.log('🎯 Help command detected')
            await this.sendHelpMessage(remoteJid)
        }
        else if (text.trim().toLowerCase().includes('test')) {
            console.log('💬 Responding to test message with auto-reply')
            await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.TEST_AUTO_REPLY)
        }
    } catch (error) {
        this.logger.error('Error processing command:', error)
        if (this.systemHandler) {
            this.systemHandler.incrementErrors()
        }
        await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.ERROR_PROCESSING)
    }
}

    async handleStatsCommand(remoteJid) {
        try {
            if (!this.systemHandler) {
                await this.sendMessage(remoteJid, '❌ System handler not initialized yet.')
                return
            }

            const statsMessage = this.systemHandler.generateStatsMessage()
            await this.sendMessage(remoteJid, statsMessage)
            console.log('✅ Stats sent successfully')
        } catch (error) {
            console.log('❌ Error in stats command:', error.message)
            await this.sendMessage(remoteJid, '❌ Failed to generate stats. Please try again.')
        }
    }

    async handleTestCommand(remoteJid, message) {
        try {
            await this.replyToMessage(remoteJid, message, BOT_CONFIG.MESSAGES.TEST_RESPONSE)
            console.log('✅ Test response sent successfully')
        } catch (error) {
            console.log('❌ Error in test command:', error.message)
            await this.sendMessage(remoteJid, '❌ Test failed. Please try again.')
        }
    }

    async handleTagAllCommand(remoteJid, message, args) {
        try {
            console.log('🎯 Starting tag all command handler')

            if (!this.groupHandler.isGroup(remoteJid)) {
                await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.ERROR_NOT_GROUP)
                return
            }

            console.log('✅ Group detected, proceeding with tag all')

            await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.PROCESSING_TAGALL)

            const customMessage = args.length > 0 ? args.join(' ') : null

            const tagMessage = await this.groupHandler.createTagAllMessage(remoteJid, customMessage)
            
            if (!tagMessage) {
                await this.sendMessage(remoteJid, '❌ Failed to get group member list.')
                return
            }

            await this.sendMessageWithMentions(remoteJid, tagMessage.text, tagMessage.mentions)
            await this.replyToMessage(remoteJid, message, `✅ Tagged ${tagMessage.mentions.length} members`)
            console.log('✅ Tag all message sent successfully')

        } catch (error) {
            console.log('❌ Error in tag all command:', error.message)
            this.logger.error('Error in tag all command:', error)
            await this.sendMessage(remoteJid, '❌ Failed to tag all members. Please try again.')
        }
    }

    async handleStickerCommand(remoteJid, message, quotedMessage) {
        try {
            console.log('🎯 Starting sticker command handler')

            const actualMessage = MessageHelper.getMessageContent(message.message)
            const contextInfo = MessageHelper.getContextInfo(message.message)

            console.log('📦 Actual message structure:', Object.keys(actualMessage))
            console.log('🔗 Context info available:', !!contextInfo)

            let finalQuotedMessage = quotedMessage
            if (!finalQuotedMessage && contextInfo?.quotedMessage) {
                console.log('🔄 Using quoted message from context info')
                finalQuotedMessage = contextInfo.quotedMessage
            }

            console.log('📝 Final quoted message available:', !!finalQuotedMessage)
            if (finalQuotedMessage) {
                console.log('📝 Final quoted message keys:', Object.keys(finalQuotedMessage))
            }

            let imageMessage = actualMessage.imageMessage
            let videoMessage = actualMessage.videoMessage
            let mediaSource = 'current'

            console.log('📦 Current message - Image:', !!imageMessage, 'Video:', !!videoMessage)

            if (!imageMessage && !videoMessage && finalQuotedMessage) {
                console.log('🔍 Checking quoted message for media using enhanced extraction')
                
                const quotedMedia = MessageHelper.extractMediaFromQuoted(finalQuotedMessage)
                
                if (quotedMedia) {
                    console.log(`✅ Found ${quotedMedia.type} in quoted message`)
                    if (quotedMedia.type === 'image') {
                        imageMessage = quotedMedia.message
                        mediaSource = 'quoted'
                    } else if (quotedMedia.type === 'video') {
                        videoMessage = quotedMedia.message
                        mediaSource = 'quoted'
                    }
                }
            }

            console.log('🖼️ Final - Image message found:', !!imageMessage)
            console.log('🎥 Final - Video message found:', !!videoMessage)
            console.log('📍 Media source:', mediaSource)

            if (!imageMessage && !videoMessage) {
                console.log('❌ No media found in any location')
                await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.ERROR_NO_MEDIA)
                return
            }

            await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.PROCESSING_STICKER)

            let buffer
            let stickerBuffer

            let msgToDownload

            if (imageMessage) {
                console.log('📥 Downloading image message from:', mediaSource)

                if (mediaSource === 'quoted') {
                    msgToDownload = {
                        message: { imageMessage },
                        key: message.key
                    }
                } else {
                    msgToDownload = {
                        message: { imageMessage },
                        key: message.key
                    }
                }

                console.log('📥 Download message structure:', Object.keys(msgToDownload.message))
                buffer = await downloadMediaMessage(msgToDownload, 'buffer', {})
                stickerBuffer = await this.stickerHandler.imageToSticker(buffer)

            } else if (videoMessage) {
                console.log('📥 Downloading video message from:', mediaSource)

                if (mediaSource === 'quoted') {
                    msgToDownload = {
                        message: { videoMessage },
                        key: message.key
                    }
                } else {
                    msgToDownload = {
                        message: { videoMessage },
                        key: message.key
                    }
                }

                console.log('📥 Download message structure:', Object.keys(msgToDownload.message))
                buffer = await downloadMediaMessage(msgToDownload, 'buffer', {})
                stickerBuffer = await this.stickerHandler.videoToSticker(buffer)
            }

            console.log('📤 Sending sticker...')
            await this.sendSticker(remoteJid, stickerBuffer)

            await this.replyToMessage(remoteJid, message, BOT_CONFIG.MESSAGES.SUCCESS_STICKER)
            console.log('✅ Sticker sent successfully')

        } catch (error) {
            console.log('❌ Error in sticker command:', error.message)
            this.logger.error('Error creating sticker:', error)
            await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.ERROR_STICKER_CREATION)
        }
    }

    async handleToImageHDCommand(remoteJid, message, quotedMessage) {
        try {
            const stickerMessage = quotedMessage?.stickerMessage

            if (!stickerMessage) {
                await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.ERROR_NO_STICKER)
                return
            }

            await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.PROCESSING_IMAGE_HD)

            const msgToDownload = {
                message: { stickerMessage },
                key: message.key
            }

            const buffer = await downloadMediaMessage(msgToDownload, 'buffer', {})
            const imageBuffer = await this.imageHandler.stickerToImageWithSize(buffer, 720, 720)
            await this.sendImage(remoteJid, imageBuffer, '🖼️ Converted to HD image (720p)')

            await this.replyToMessage(remoteJid, message, BOT_CONFIG.MESSAGES.SUCCESS_IMAGE)

        } catch (error) {
            this.logger.error('Error converting to HD image:', error)
            await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.ERROR_IMAGE_CONVERSION)
        }
    }

    async handleToImageCommand(remoteJid, message, quotedMessage) {
        try {
            const stickerMessage = quotedMessage?.stickerMessage

            if (!stickerMessage) {
                await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.ERROR_NO_STICKER)
                return
            }

            await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.PROCESSING_IMAGE)

            const msgToDownload = {
                message: { stickerMessage },
                key: message.key
            }

            const buffer = await downloadMediaMessage(msgToDownload, 'buffer', {})
            const imageBuffer = await this.imageHandler.stickerToImage(buffer)
            await this.sendImage(remoteJid, imageBuffer)

            await this.replyToMessage(remoteJid, message, BOT_CONFIG.MESSAGES.SUCCESS_IMAGE)

        } catch (error) {
            this.logger.error('Error converting to image:', error)
            await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.ERROR_IMAGE_CONVERSION)
        }
    }

    async handleToImageOriginalCommand(remoteJid, message, quotedMessage) {
        try {
            const stickerMessage = quotedMessage?.stickerMessage

            if (!stickerMessage) {
                await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.ERROR_NO_STICKER)
                return
            }

            await this.sendMessage(remoteJid, '🔄 Converting with original aspect ratio...')

            const msgToDownload = {
                message: { stickerMessage },
                key: message.key
            }

            const buffer = await downloadMediaMessage(msgToDownload, 'buffer', {})
            const imageBuffer = await this.imageHandler.stickerToImage(buffer)
            await this.sendImage(remoteJid, imageBuffer, '🖼️ Converted with original dimensions')
            
            await this.replyToMessage(remoteJid, message, BOT_CONFIG.MESSAGES.SUCCESS_IMAGE)

        } catch (error) {
            this.logger.error('Error converting to original image:', error)
            await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.ERROR_IMAGE_CONVERSION)
        }
    }

    async handleToGifCommand(remoteJid, message, quotedMessage) {
        try {
            const stickerMessage = quotedMessage?.stickerMessage

            if (!stickerMessage) {
                await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.ERROR_NO_ANIMATED_STICKER)
                return
            }

            if (!stickerMessage.isAnimated) {
                await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.ERROR_NOT_ANIMATED)
                return
            }

            await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.PROCESSING_GIF)

            const msgToDownload = {
                message: { stickerMessage },
                key: message.key
            }

            const buffer = await downloadMediaMessage(msgToDownload, 'buffer', {})
            const gifBuffer = await this.gifHandler.stickerToGif(buffer)
            await this.sendVideo(remoteJid, gifBuffer, true)
            
            await this.replyToMessage(remoteJid, message, BOT_CONFIG.MESSAGES.SUCCESS_GIF)

        } catch (error) {
            this.logger.error('Error converting to GIF:', error)
            await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.ERROR_GIF_CONVERSION)
        }
    }

    async sendHelpMessage(remoteJid) {
        await this.sendMessage(remoteJid, BOT_CONFIG.MESSAGES.HELP)
    }

    async handleCall(call) {
        for (const callData of call) {
            if (callData.status === 'offer') {
                try {
                    await this.sock.rejectCall(callData.id, callData.from)
                    await this.sendMessage(callData.from, BOT_CONFIG.MESSAGES.CALL_REJECTED)
                } catch (error) {
                    this.logger.error('Error handling call:', error)
                }
            }
        }
    }

    async sendMessage(jid, text) {
        try {
            console.log('📤 Sending message to:', jid)
            return await this.sock.sendMessage(jid, { text })
        } catch (error) {
            this.logger.error('Error sending message:', error)
            throw error
        }
    }

    async replyToMessage(jid, originalMessage, text) {
        try {
            console.log('📤 Replying to message in:', jid)
            return await this.sock.sendMessage(jid, { 
                text,
                quoted: originalMessage
            })
        } catch (error) {
            this.logger.error('Error replying to message:', error)
            throw error
        }
    }

    async sendMessageWithMentions(jid, text, mentions) {
        try {
            console.log('📤 Sending message with mentions to:', jid)
            console.log('👥 Mentioning:', mentions.length, 'users')
            return await this.sock.sendMessage(jid, { 
                text,
                mentions
            })
        } catch (error) {
            this.logger.error('Error sending message with mentions:', error)
            throw error
        }
    }

    async sendSticker(jid, buffer) {
        try {
            console.log('📤 Sending sticker to:', jid)
            return await this.sock.sendMessage(jid, {
                sticker: buffer
            })
        } catch (error) {
            this.logger.error('Error sending sticker:', error)
            throw error
        }
    }

    async sendImage(jid, buffer, caption = '🖼️ Converted from sticker') {
        try {
            console.log('📤 Sending image to:', jid)
            return await this.sock.sendMessage(jid, {
                image: buffer,
                caption: caption
            })
        } catch (error) {
            this.logger.error('Error sending image:', error)
            throw error
        }
    }

    async sendVideo(jid, buffer, gifPlayback = false) {
        try {
            console.log('📤 Sending video to:', jid)
            return await this.sock.sendMessage(jid, {
                video: buffer,
                gifPlayback,
                caption: gifPlayback ? '🎬 Converted from animated sticker' : undefined
            })
        } catch (error) {
            this.logger.error('Error sending video:', error)
            throw error
        }
    }
}

process.on('SIGINT', () => {
    console.log('\n👋 Bot shutting down gracefully...')
    process.exit(0)
})

process.on('SIGTERM', () => {
    console.log('\n👋 Bot terminated gracefully...')
    process.exit(0)
})

process.on('unhandledRejection', (err) => {
    console.error('Unhandled promise rejection:', err)
})

process.on('uncaughtException', (err) => {
    console.error('Uncaught exception:', err)
    process.exit(1)
})

const bot = new WhatsAppBot()
bot.start()