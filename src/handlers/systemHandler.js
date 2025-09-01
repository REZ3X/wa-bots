import os from 'os'
import fs from 'fs'
import { join } from 'path'

export class SystemHandler {
    constructor(sock, startTime) {
        this.sock = sock
        this.startTime = startTime
        this.processedCommands = 0
        this.processedMessages = 0
        this.errors = 0
    }

    incrementProcessedCommands() {
        this.processedCommands++
    }

    incrementProcessedMessages() {
        this.processedMessages++
    }

    incrementErrors() {
        this.errors++
    }

    getSystemInfo() {
        const totalMemory = os.totalmem()
        const freeMemory = os.freemem()
        const usedMemory = totalMemory - freeMemory
        const memoryUsage = process.memoryUsage()

        return {
            platform: os.platform(),
            architecture: os.arch(),
            nodeVersion: process.version,
            totalMemory: this.formatBytes(totalMemory),
            usedMemory: this.formatBytes(usedMemory),
            freeMemory: this.formatBytes(freeMemory),
            memoryUsagePercent: ((usedMemory / totalMemory) * 100).toFixed(2),
            processMemory: {
                rss: this.formatBytes(memoryUsage.rss),
                heapTotal: this.formatBytes(memoryUsage.heapTotal),
                heapUsed: this.formatBytes(memoryUsage.heapUsed),
                external: this.formatBytes(memoryUsage.external)
            },
            cpus: os.cpus().length,
            loadAverage: os.loadavg(),
            uptime: this.formatUptime(os.uptime())
        }
    }

    getBotStats() {
        const now = Date.now()
        const uptime = now - this.startTime
        const botNumber = this.sock.user?.id?.replace('@s.whatsapp.net', '') || 'Unknown'

        return {
            botNumber,
            uptime: this.formatUptime(uptime / 1000),
            processedMessages: this.processedMessages,
            processedCommands: this.processedCommands,
            errors: this.errors,
            connectionState: 'Connected', 
            startTime: new Date(this.startTime).toLocaleString('en-US', {
                timeZone: 'Asia/Jakarta',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit'
            })
        }
    }

    generateStatsMessage() {
        const systemInfo = this.getSystemInfo()
        const botStats = this.getBotStats()

        const timestamp = new Date().toLocaleString('id-ID', {
            timeZone: 'Asia/Jakarta',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        })

        return `📊 Bot & Server Status

🤖 Bot Information:
• Status: ${botStats.connectionState}
• Uptime: ${botStats.uptime}
• Started: ${botStats.startTime}

📈 Bot Statistics:
• Messages Processed: ${botStats.processedMessages}
• Commands Executed: ${botStats.processedCommands}
• Errors: ${botStats.errors}
• Success Rate: ${this.calculateSuccessRate()}%

💻 Server Information:
• Platform: ${systemInfo.platform} (${systemInfo.architecture})
• Node.js: ${systemInfo.nodeVersion}
• CPUs: ${systemInfo.cpus} cores
• Server Uptime: ${systemInfo.uptime}

🔋 Memory Usage:
• System Memory: ${systemInfo.usedMemory} / ${systemInfo.totalMemory} (${systemInfo.memoryUsagePercent}%)
• Free Memory: ${systemInfo.freeMemory}
• Process Memory: ${systemInfo.processMemory.rss}
• Heap Used: ${systemInfo.processMemory.heapUsed}

⏰ Generated: ${timestamp}
🌏 Timezone: Asia/Jakarta (WIB)`
    }

    formatBytes(bytes) {
        if (bytes === 0) return '0 B'
        const k = 1024
        const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
        const i = Math.floor(Math.log(bytes) / Math.log(k))
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
    }

    formatUptime(seconds) {
        const days = Math.floor(seconds / 86400)
        const hours = Math.floor((seconds % 86400) / 3600)
        const minutes = Math.floor((seconds % 3600) / 60)
        const remainingSeconds = Math.floor(seconds % 60)

        let result = ''
        if (days > 0) result += `${days}d `
        if (hours > 0) result += `${hours}h `
        if (minutes > 0) result += `${minutes}m `
        result += `${remainingSeconds}s`

        return result.trim()
    }

    calculateSuccessRate() {
        const total = this.processedCommands + this.errors
        if (total === 0) return 100
        return ((this.processedCommands / total) * 100).toFixed(1)
    }
}