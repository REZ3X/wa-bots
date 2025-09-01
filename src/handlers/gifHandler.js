import ffmpeg from 'fluent-ffmpeg'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import { BOT_CONFIG, FFMPEG_OPTIONS } from '../config/constants.js'
import { FileHelper } from '../utils/helpers.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

export class GifHandler {
    constructor() {
        this.tempDir = join(__dirname, '../../', BOT_CONFIG.TEMP_DIR)
        FileHelper.ensureDir(this.tempDir)
    }

    async stickerToGif(buffer) {
        return new Promise((resolve, reject) => {
            const tempInput = join(this.tempDir, FileHelper.generateTempPath('.webp'))
            const tempOutput = join(this.tempDir, FileHelper.generateTempPath('.mp4'))

            try {
                fs.writeFileSync(tempInput, buffer)

                ffmpeg(tempInput)
                    .outputOptions(FFMPEG_OPTIONS.STICKER_TO_GIF)
                    .output(tempOutput)
                    .on('end', () => {
                        try {
                            const gifBuffer = fs.readFileSync(tempOutput)
                            this.cleanup([tempInput, tempOutput])
                            resolve(gifBuffer)
                        } catch (error) {
                            reject(new Error(`Failed to read output: ${error.message}`))
                        }
                    })
                    .on('error', (error) => {
                        this.cleanup([tempInput, tempOutput])
                        reject(new Error(`FFmpeg error: ${error.message}`))
                    })
                    .run()

            } catch (error) {
                reject(new Error(`Failed to process sticker: ${error.message}`))
            }
        })
    }

    cleanup(files) {
        files.forEach(file => {
            FileHelper.cleanupFile(file)
        })
    }
}