import fs from 'fs'
import { join } from 'path'

export class FileHelper {
    static ensureDir(dirPath) {
        if (!fs.existsSync(dirPath)) {
            fs.mkdirSync(dirPath, { recursive: true })
        }
    }

    static cleanupFile(filePath) {
        try {
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath)
                return true
            }
        } catch (error) {
            console.warn(`Failed to cleanup file ${filePath}:`, error.message)
        }
        return false
    }

    static generateTempPath(extension = '') {
        const timestamp = Date.now()
        const random = Math.random().toString(36).substring(7)
        return `temp_${timestamp}_${random}${extension}`
    }
}

export class MessageHelper {
    static extractText(message) {
        if (message.conversation) {
            return message.conversation
        }
 
        if (message.extendedTextMessage?.text) {
            return message.extendedTextMessage.text
        }

        if (message.ephemeralMessage?.message) {
            const ephemeralMsg = message.ephemeralMessage.message
            
            if (ephemeralMsg.conversation) {
                return ephemeralMsg.conversation
            }
            
            if (ephemeralMsg.extendedTextMessage?.text) {
                return ephemeralMsg.extendedTextMessage.text
            }
            
            if (ephemeralMsg.imageMessage?.caption) {
                return ephemeralMsg.imageMessage.caption
            }
            
            if (ephemeralMsg.videoMessage?.caption) {
                return ephemeralMsg.videoMessage.caption
            }
        }

        if (message.imageMessage?.caption) {
            return message.imageMessage.caption
        }

        if (message.videoMessage?.caption) {
            return message.videoMessage.caption
        }

        if (message.documentMessage?.caption) {
            return message.documentMessage.caption
        }
        
        return ''
    }

    static hasQuotedMessage(message) {
        if (message.extendedTextMessage?.contextInfo?.quotedMessage) {
            return true
        }
        
        if (message.ephemeralMessage?.message?.extendedTextMessage?.contextInfo?.quotedMessage) {
            return true
        }
        
        return false
    }

    static getQuotedMessage(message) {
        console.log('🔍 Getting quoted message from:', Object.keys(message))

        if (message.extendedTextMessage?.contextInfo?.quotedMessage) {
            console.log('📄 Found regular quoted message')
            return message.extendedTextMessage.contextInfo.quotedMessage
        }

        if (message.ephemeralMessage?.message?.extendedTextMessage?.contextInfo?.quotedMessage) {
            console.log('📄 Found ephemeral quoted message')
            return message.ephemeralMessage.message.extendedTextMessage.contextInfo.quotedMessage
        }
        
        console.log('📄 No quoted message found')
        return null
    }

    static isCommand(text) {
        return text.startsWith('/')
    }

    static parseCommand(text) {
        const parts = text.trim().split(' ')
        const command = parts[0].toLowerCase()
        const args = parts.slice(1)
        return { command, args }
    }

    static getMessageContent(message) {
        if (message.ephemeralMessage?.message) {
            return message.ephemeralMessage.message
        }
        return message
    }

    static getMediaMessage(message, messageType) {
        const actualMessage = this.getMessageContent(message)
        return actualMessage[messageType]
    }

    static getContextInfo(message) {
        console.log('🔍 Getting context info from message keys:', Object.keys(message))
        
        if (message.extendedTextMessage?.contextInfo) {
            console.log('📄 Found regular context info')
            return message.extendedTextMessage.contextInfo
        }

        if (message.ephemeralMessage?.message?.extendedTextMessage?.contextInfo) {
            console.log('📄 Found ephemeral context info')
            return message.ephemeralMessage.message.extendedTextMessage.contextInfo
        }
        
        console.log('📄 No context info found')
        return null
    }

    static extractMediaFromQuoted(quotedMessage) {
        console.log('🔍 Extracting media from quoted message with keys:', Object.keys(quotedMessage))
        
        if (quotedMessage.imageMessage) {
            console.log('📸 Found direct image in quoted message')
            return { type: 'image', message: quotedMessage.imageMessage }
        }
        
        if (quotedMessage.videoMessage) {
            console.log('🎥 Found direct video in quoted message')
            return { type: 'video', message: quotedMessage.videoMessage }
        }
        
        if (quotedMessage.ephemeralMessage?.message) {
            console.log('⏰ Quoted message is also ephemeral, checking nested content')
            const nestedMessage = quotedMessage.ephemeralMessage.message
            console.log('⏰ Nested message keys:', Object.keys(nestedMessage))
            
            if (nestedMessage.imageMessage) {
                console.log('📸 Found image in nested ephemeral quoted message')
                return { type: 'image', message: nestedMessage.imageMessage }
            }
            
            if (nestedMessage.videoMessage) {
                console.log('🎥 Found video in nested ephemeral quoted message')
                return { type: 'video', message: nestedMessage.videoMessage }
            }
        }
        
        console.log('❌ No media found in quoted message')
        return null
    }

    static getQuotedMessageAdvanced(message) {
        console.log('🔍 Advanced quoted message extraction')

        const contextInfo = this.getContextInfo(message)
        
        if (contextInfo) {
            console.log('🔗 Context info found, keys:', Object.keys(contextInfo))
            
            if (contextInfo.quotedMessage) {
                console.log('📄 Quoted message found in context info')
                console.log('📄 Quoted message keys:', Object.keys(contextInfo.quotedMessage))
                return contextInfo.quotedMessage
            }

            if (contextInfo.stanzaId) {
                console.log('🆔 Found stanzaId:', contextInfo.stanzaId)
                console.log('👤 Participant:', contextInfo.participant)
                console.log('💬 RemoteJid:', contextInfo.remoteJid)
            }
        }
        
        return this.getQuotedMessage(message)
    }
}