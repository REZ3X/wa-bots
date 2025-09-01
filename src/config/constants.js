export const BOT_CONFIG = {
    SESSION_DIR: 'auth_info_baileys',

    CONNECTION_TIMEOUT: 60_000,
    DEFAULT_QUERY_TIMEOUT: 0,
    KEEP_ALIVE_INTERVAL: 30_000,
    
    MAX_FILE_SIZE: 50 * 1024 * 1024, 
    STICKER_SIZE: 512, 
    MAX_VIDEO_DURATION: 10, 
    
    IMAGE_QUALITY: {
        JPEG: 98,
        PNG: 100,
        WEBP: 95
    },

    TEMP_DIR: 'temp',
    LOGS_DIR: 'logs',

    AUTO_REJECT_CALLS: true,
    MARK_ONLINE_ON_CONNECT: false,
    SYNC_FULL_HISTORY: false,
    
    COMMANDS: {
        STICKER: ['/s', '/sticker'],
        TO_IMAGE: ['/toimg', '/toimage'],
        TO_GIF: ['/togif', '/tomp4'],
        HELP: ['/help', '/menu', '/start'],
        TO_IMAGE_HD: ['/tohd', '/hd'],
        TO_IMAGE_ORIGINAL: ['/toorig', '/original'],

        TAG_ALL: ['/tagall', '/everyone', '/all'],

        STATS: ['/stats', '/status', '/info'],
        TEST: ['/test', '/ping']
    },
    
    MESSAGES: {
        HELP: `🤖 WhatsApp Sticker Bot

Available Commands:
• /s or /sticker - Reply to image/GIF to create sticker
• /toimg - Reply to sticker to convert to image (preserves original size)
• /tohd - Reply to sticker to convert to HD image (720p)
• /toorig - Reply to sticker to convert with original aspect ratio
• /togif - Reply to animated sticker to convert to GIF
• /tagall - Tag all group members
• /tagall <message> - Tag all with custom message
• /stats - Show bot and server status
• /test - Test bot response
• /help - Show this help message`,
        
        PROCESSING_STICKER: '🔄 Converting to sticker (preserving aspect ratio)...',
        PROCESSING_IMAGE: '🔄 Converting sticker to image (original quality)...',
        PROCESSING_IMAGE_HD: '🔄 Converting sticker to HD image...',
        PROCESSING_GIF: '🔄 Converting animated sticker to GIF...',
        
        ERROR_NO_MEDIA: '❌ Please reply to an image or GIF with /s or /sticker',
        ERROR_NO_STICKER: '❌ Please reply to a sticker with /toimg',
        ERROR_NO_ANIMATED_STICKER: '❌ Please reply to an animated sticker with /togif',
        ERROR_NOT_ANIMATED: '❌ This sticker is not animated. Use /toimg for static stickers.',
        ERROR_PROCESSING: '❌ An error occurred while processing your request.',
        ERROR_STICKER_CREATION: '❌ Failed to create sticker. Please try with a different image/video.',
        ERROR_IMAGE_CONVERSION: '❌ Failed to convert sticker to image.',
        ERROR_GIF_CONVERSION: '❌ Failed to convert sticker to GIF.',
        CALL_REJECTED: '❌ Sorry, I cannot accept calls. Please send text messages only.',
        

        ERROR_NOT_GROUP: '❌ This command can only be used in groups.',
        PROCESSING_TAGALL: '📢 Tagging all group members...',

        TEST_RESPONSE: '✅ Bot is working perfectly! All systems are operational.',
        TEST_AUTO_REPLY: '.',

        SUCCESS_STICKER: 'Sticker created successfully!',
        SUCCESS_IMAGE: 'Image converted successfully!',
        SUCCESS_GIF: 'GIF converted successfully!'
    }
}

export const FFMPEG_OPTIONS = {
    VIDEO_TO_STICKER: [
        '-t', '10', 
        '-vf', 'scale=512:512:force_original_aspect_ratio=decrease',
        '-c:v', 'libwebp',
        '-quality', '95',
        '-preset', 'default',
        '-loop', '0',
        '-an',
        '-vsync', '0'
    ],
    
    STICKER_TO_GIF: [
        '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        '-preset', 'fast',
        '-crf', '18' 
    ]
}