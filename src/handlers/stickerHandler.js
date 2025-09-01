import sharp from 'sharp'
import ffmpeg from 'fluent-ffmpeg'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import { BOT_CONFIG, FFMPEG_OPTIONS } from '../config/constants.js'
import { FileHelper } from '../utils/helpers.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

export class StickerHandler {
    constructor() {
        this.tempDir = join(__dirname, '../../', BOT_CONFIG.TEMP_DIR)
        FileHelper.ensureDir(this.tempDir)
    }

    async imageToSticker(buffer) {
        try {
            const metadata = await sharp(buffer).metadata()
            console.log('📊 Original image size:', metadata.width, 'x', metadata.height)

            const maxSize = BOT_CONFIG.STICKER_SIZE
            let { width, height } = metadata
            
            if (width > height) {
                if (width > maxSize) {
                    height = Math.round((height * maxSize) / width)
                    width = maxSize
                }
            } else {
                if (height > maxSize) {
                    width = Math.round((width * maxSize) / height)
                    height = maxSize
                }
            }
            
            console.log('📊 Calculated sticker size:', width, 'x', height)

            const processedBuffer = await sharp(buffer)
                .resize(width, height, {
                    fit: 'inside', 
                    withoutEnlargement: false
                })
                .webp({
                    quality: 100,
                    lossless: false,
                    effort: 6,
                    smartSubsample: true 
                })
                .toBuffer()

            return processedBuffer
        } catch (error) {
            throw new Error(`Failed to convert image to sticker: ${error.message}`)
        }
    }

    async videoToSticker(buffer) {
        return new Promise((resolve, reject) => {
            const tempInput = join(this.tempDir, FileHelper.generateTempPath('.mp4'))
            const tempOutput = join(this.tempDir, FileHelper.generateTempPath('.webp'))

            try {
                fs.writeFileSync(tempInput, buffer)

                ffmpeg.ffprobe(tempInput, (err, metadata) => {
                    if (err) {
                        this.cleanup([tempInput, tempOutput])
                        reject(new Error(`FFprobe error: ${err.message}`))
                        return
                    }

                    const videoStream = metadata.streams.find(stream => stream.codec_type === 'video')
                    if (!videoStream) {
                        this.cleanup([tempInput, tempOutput])
                        reject(new Error('No video stream found'))
                        return
                    }

                    const { width, height } = videoStream
                    console.log('📊 Original video size:', width, 'x', height)

                    const maxSize = BOT_CONFIG.STICKER_SIZE
                    let scaleFilter

                    if (width > height) {
                        scaleFilter = `scale=${maxSize}:-1`
                    } else {
                        scaleFilter = `scale=-1:${maxSize}`
                    }

                    console.log('🎬 Using scale filter:', scaleFilter)

                    ffmpeg(tempInput)
                        .inputOptions(['-t', BOT_CONFIG.MAX_VIDEO_DURATION.toString()])
                        .outputOptions([
                            '-vf', scaleFilter,
                            '-c:v', 'libwebp',
                            '-quality', '95', 
                            '-preset', 'default',
                            '-loop', '0',
                            '-an',
                            '-vsync', '0'
                        ])
                        .output(tempOutput)
                        .on('end', () => {
                            try {
                                const stickerBuffer = fs.readFileSync(tempOutput)
                                this.cleanup([tempInput, tempOutput])
                                resolve(stickerBuffer)
                            } catch (error) {
                                reject(new Error(`Failed to read output: ${error.message}`))
                            }
                        })
                        .on('error', (error) => {
                            this.cleanup([tempInput, tempOutput])
                            reject(new Error(`FFmpeg error: ${error.message}`))
                        })
                        .run()
                })

            } catch (error) {
                reject(new Error(`Failed to process video: ${error.message}`))
            }
        })
    }

    cleanup(files) {
        files.forEach(file => {
            FileHelper.cleanupFile(file)
        })
    }
}