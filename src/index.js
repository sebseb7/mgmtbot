import dotenv from 'dotenv';
import { initDatabase } from './database.js';
import { setupBot } from './bot.js';

dotenv.config();

const token = process.env.TELEGRAM_BOT_TOKEN;
const allowedUserIds = (process.env.ALLOWED_USER_IDS || '').split(',').map(id => id.trim());

if (!token) {
    console.error('TELEGRAM_BOT_TOKEN is missing in .env');
    process.exit(1);
}

async function start() {
    try {
        await initDatabase();
        console.log('Database initialized.');

        const bot = await setupBot(token, allowedUserIds);
        bot.launch();
        console.log('Bot started.');

        // Enable graceful stop
        process.once('SIGINT', () => bot.stop('SIGINT'));
        process.once('SIGTERM', () => bot.stop('SIGTERM'));
    } catch (error) {
        console.error('Failed to start app:', error);
    }
}

start();
