# Legal Cowork

AI-powered legal workspace built on OpenCode SDK. A desktop application for legal professionals featuring intelligent document processing, contract review, and legal translation.

## Features

- **AI-Powered Tasks**: Natural language interface for legal tasks
- **Skills System**: Customizable AI skills for legal workflows
- **Document Processing**: Support for Word, PDF, and text documents
- **Multi-Platform**: Available for macOS, Windows, and Linux
- **Docker Sandbox**: Secure isolated execution environment
- **MCP Connectors**: Extensible tool integrations

## Tech Stack

- **Frontend**: Electron + React + TypeScript
- **State Management**: Zustand
- **AI SDK**: @opencode-ai/sdk
- **Database**: SQLite (better-sqlite3)
- **Sandbox**: Docker
- **Build**: electron-vite + electron-builder

## Getting Started

### Prerequisites

- Node.js 20+
- Docker Desktop
- npm or yarn

### Installation

```bash
# Clone the repository
git clone https://github.com/your-username/legal-cowork.git
cd legal-cowork

# Install dependencies
npm install

# Build Docker sandbox image
npm run docker:build

# Start development
npm run dev
```

### Building

```bash
# Build for current platform
npm run build

# Build for specific platforms
npm run build:mac
npm run build:win
npm run build:linux
```

## Project Structure

```
legal-cowork/
├── src/
│   ├── main/           # Electron main process
│   │   ├── services/   # Core services (Docker, DB, OpenCode)
│   │   └── preload.ts  # IPC bridge
│   ├── renderer/       # React UI
│   │   ├── components/ # UI components
│   │   ├── pages/      # Page components
│   │   └── stores/     # Zustand stores
│   └── shared/         # Shared types
├── docker/             # Docker sandbox configuration
├── skills/             # Preset skills
└── docs/               # Documentation
```

## Skills

Skills are customizable AI instructions that guide Claude for specific tasks. Create your own skills or use the preset ones:

- **Legal Translation**: Professional legal document translation
- More coming soon...

## License
123
MIT
