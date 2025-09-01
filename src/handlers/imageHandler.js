import sharp from 'sharp'

export class ImageHandler {
    async stickerToImage(buffer) {
        try {
            const metadata = await sharp(buffer).metadata()
            console.log('📊 Original sticker size:', metadata.width, 'x', metadata.height)
 
            const imageBuffer = await sharp(buffer)
                .jpeg({ 
                    quality: 98,
                    progressive: true,
                    mozjpeg: true 
                })
                .toBuffer()

            console.log('✅ Converted sticker to image with original dimensions')
            return imageBuffer
            
        } catch (error) {
            try {
                console.log('⚠️ JPEG conversion failed, trying PNG...')
                const imageBuffer = await sharp(buffer)
                    .png({ 
                        quality: 100,
                        compressionLevel: 6,
                        progressive: true
                    })
                    .toBuffer()
                
                console.log('✅ Converted sticker to PNG with original dimensions')
                return imageBuffer
                
            } catch (pngError) {
                throw new Error(`Failed to convert sticker to image: ${error.message}`)
            }
        }
    }

    async stickerToImageWithSize(buffer, width, height) {
        try {
            const imageBuffer = await sharp(buffer)
                .resize(width, height, {
                    fit: 'inside',
                    withoutEnlargement: true
                })
                .jpeg({ 
                    quality: 98,
                    progressive: true,
                    mozjpeg: true
                })
                .toBuffer()

            return imageBuffer
        } catch (error) {
            throw new Error(`Failed to convert sticker to custom size image: ${error.message}`)
        }
    }
}