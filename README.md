# mgmtbot

A Telegram bot designed to assist with planning tasks. It integrates with advanced AI models (Claude via AWS Bedrock and OpenAI's Whisper) to provide intelligent responses, manage a database, schedule reminders, and perform web searches.

## Features

- **Intelligent Conversation**: Uses Claude (via AWS Bedrock) to understand and respond to user queries in natural language.
- **Audio Transcription**: Supports voice messages by transcribing them using OpenAI's Whisper model.
- **Database Management**: Capable of creating, querying, and managing a SQLite database to store and retrieve information.
- **Task Management**: Includes tools for managing todo lists and scheduling wakeups/reminders.
- **Web Search**: Can perform web searches using the Tavily API to provide up-to-date information.
- **Persistent Memory**: Maintains a "note to self" to persist context between conversations.
- **Access Control**: Restricts access to authorized Telegram users only.

## Prerequisites

- Node.js (v18 or higher)
- A Telegram Bot Token (from @BotFather)
- AWS Credentials with access to Bedrock (Claude models)
- OpenAI API Key (for Whisper audio transcription)
- Tavily API Key (for web search capabilities)

## Installation

1. **Clone the repository:**
   ```bash
   git clone <repository-url>
   cd mgmtbot
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure environment variables:**
   Copy the example environment file to `.env`:
   ```bash
   cp .env.example .env
   ```
   Open `.env` and fill in the required values:
   - `TELEGRAM_BOT_TOKEN`: Your Telegram bot token.
   - `ALLOWED_USER_IDS`: Comma-separated list of Telegram User IDs allowed to use the bot.
   - `AWS_ACCESS_KEY_ID`: Your AWS Access Key ID.
   - `AWS_SECRET_ACCESS_KEY`: Your AWS Secret Access Key.
   - `AWS_REGION`: AWS Region for Bedrock (e.g., `eu-central-1`).
   - `OPENAI_API_KEY`: Your OpenAI API Key.
   - `TAVILY_API_KEY`: Your Tavily API Key.
   - `INSTITUTION_NAME`: The name of the institution/organization the bot is managing.

## Usage

To start the bot, run:

```bash
npm start
```

The bot will initialize the database and connect to Telegram. You can then interact with it via your Telegram client.

## Project Structure

- `src/index.js`: Application entry point.
- `src/bot.js`: Main bot logic, message handling, and tool integration.
- `src/config.js`: Configuration settings and system prompt template.
- `src/database.js`: Database initialization and helper functions.
- `src/llmInterrogate.js`: Logic for interacting with the LLM and processing tool calls.
- `src/tools/`: Contains individual tool implementations:
  - `fileTools.js`: File system operations.
  - `readTheManualTool.js`: Access to internal documentation.
  - `scheduleWakeupTool.js`: Scheduling future notifications.
  - `setNoteToSelfTool.js`: Persisting internal notes.
  - `sqlQueryTool.js`: Executing SQL queries.
  - `updateTodosTool.js`: Managing todo items.
  - `webSearchTool.js`: Web search functionality.

## License

[0BSD](LICENSE)
