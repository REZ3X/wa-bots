export class GroupHandler {
    constructor(sock) {
        this.sock = sock
    }

    isGroup(jid) {
        return jid.endsWith('@g.us')
    }

    async isUserAdmin(groupJid, userJid) {
        try {
            const groupMetadata = await this.sock.groupMetadata(groupJid)
            const userParticipant = groupMetadata.participants.find(
                participant => participant.id === userJid
            )
            
            return userParticipant && (userParticipant.admin === 'admin' || userParticipant.admin === 'superadmin')
        } catch (error) {
            console.log('Error checking admin status:', error.message)
            return false
        }
    }

    async isBotAdmin(groupJid) {
        try {
            const groupMetadata = await this.sock.groupMetadata(groupJid)
            const botJid = this.sock.user.id
            const botParticipant = groupMetadata.participants.find(
                participant => participant.id === botJid
            )
            
            return botParticipant && (botParticipant.admin === 'admin' || botParticipant.admin === 'superadmin')
        } catch (error) {
            console.log('Error checking bot admin status:', error.message)
            return false
        }
    }

    async getGroupMembers(groupJid) {
        try {
            const groupMetadata = await this.sock.groupMetadata(groupJid)
            return groupMetadata.participants.map(participant => participant.id)
        } catch (error) {
            console.log('Error getting group members:', error.message)
            return []
        }
    }

    async getGroupInfo(groupJid) {
        try {
            const groupMetadata = await this.sock.groupMetadata(groupJid)
            return {
                name: groupMetadata.subject,
                description: groupMetadata.desc,
                memberCount: groupMetadata.participants.length,
                creation: groupMetadata.creation,
                owner: groupMetadata.owner
            }
        } catch (error) {
            console.log('Error getting group info:', error.message)
            return null
        }
    }

    formatMentions(memberJids) {
        return memberJids.map(jid => `@${jid.split('@')[0]}`).join(' ')
    }

    async createTagAllMessage(groupJid, customMessage = null) {
        try {
            const members = await this.getGroupMembers(groupJid)
            
            if (members.length === 0) {
                return null
            }

            const botJid = this.sock.user.id
            const membersToTag = members.filter(member => member !== botJid)
            
            const mentions = this.formatMentions(membersToTag)

            let message
            if (customMessage) {
                message = `${customMessage}\n\n${mentions}`
            } else {
                message = `📢 Group notification\n\n${mentions}`
            }

            return {
                text: message,
                mentions: membersToTag
            }
        } catch (error) {
            console.log('Error creating tag all message:', error.message)
            return null
        }
    }

    async getGroupAdmins(groupJid) {
        try {
            const groupMetadata = await this.sock.groupMetadata(groupJid)
            return groupMetadata.participants
                .filter(participant => participant.admin === 'admin' || participant.admin === 'superadmin')
                .map(participant => participant.id)
        } catch (error) {
            console.log('Error getting group admins:', error.message)
            return []
        }
    }
}