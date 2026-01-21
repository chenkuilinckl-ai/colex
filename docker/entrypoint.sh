#!/bin/bash
set -e

echo "Starting Legal Cowork Sandbox..."

# Print configured providers
echo "Checking API key environment variables..."
[ -n "$GOOGLE_GENERATIVE_AI_API_KEY" ] && echo "  - Google AI: configured"
[ -n "$OPENAI_API_KEY" ] && echo "  - OpenAI: configured"
[ -n "$ANTHROPIC_API_KEY" ] && echo "  - Anthropic: configured"
[ -n "$OPENAI_COMPATIBLE_API_KEY" ] && echo "  - OpenAI Compatible: configured"

# Create OpenCode configuration directory
echo "Creating OpenCode configuration..."
mkdir -p /workspace/.opencode

# Generate MCP configuration from environment variable
MCP_CONFIG_BLOCK=""
if [ -n "$MCP_SERVERS_CONFIG" ]; then
  echo "Generating MCP server configuration..."

  # Create a temp JS file to generate MCP config
  cat > /tmp/generate-mcp-config.js << 'JSEOF'
try {
  const servers = JSON.parse(process.env.MCP_SERVERS_CONFIG || '[]');
  const mcpConfig = {};

  servers.forEach(server => {
    if (!server.enabled) return;

    const name = server.name.toLowerCase().replace(/\s+/g, '-');

    if (server.runMode === 'remote') {
      mcpConfig[name] = {
        type: 'remote',
        url: server.remoteUrl,
        enabled: true
      };
      if (server.remoteHeaders && Object.keys(server.remoteHeaders).length > 0) {
        mcpConfig[name].headers = server.remoteHeaders;
      }
    } else {
      // Local mode - MCP server runs on host, OpenCode connects via host.docker.internal
      mcpConfig[name] = {
        type: 'remote',
        url: `http://host.docker.internal:${server.assignedPort}/sse`,
        enabled: true
      };
    }
  });

  if (Object.keys(mcpConfig).length > 0) {
    console.log(',\n  "mcp": ' + JSON.stringify(mcpConfig, null, 2));
  }
} catch (error) {
  console.error('Error generating MCP config:', error.message);
}
JSEOF

  MCP_CONFIG_BLOCK=$(node /tmp/generate-mcp-config.js)
  rm -f /tmp/generate-mcp-config.js

  if [ -n "$MCP_CONFIG_BLOCK" ]; then
    echo "MCP configuration generated successfully"
  else
    echo "No MCP servers configured or error occurred"
  fi
fi

# Create opencode.json config with build mode as default and MCP config
cat > /workspace/.opencode/opencode.json << EOF
{
  "\$schema": "https://opencode.ai/config.json",
  "default_agent": "build",
  "permission": {
    "write": "allow",
    "edit": "allow",
    "bash": "allow"
  },
  "tools": {
    "todowrite": true,
    "todoread": true,
    "question": true
  }${MCP_CONFIG_BLOCK}
}
EOF

echo "OpenCode configuration created"
cat /workspace/.opencode/opencode.json

# Start OpenCode server in background
echo "Starting OpenCode server on port 4096..."
cd /workspace && opencode serve --port 4096 --hostname 0.0.0.0 &

# Wait for server to be ready
echo "Waiting for OpenCode server to be ready..."
max_attempts=60
attempt=0

while [ $attempt -lt $max_attempts ]; do
    # Try the root endpoint or a simple GET
    if curl -s http://localhost:4096/ > /dev/null 2>&1; then
        echo "OpenCode server is ready!"
        break
    fi
    attempt=$((attempt + 1))
    sleep 1
done

if [ $attempt -eq $max_attempts ]; then
    echo "Warning: OpenCode server may not be fully ready after $max_attempts seconds"
fi

# Keep container running
echo "Sandbox is running. Workspace: /workspace, Output: /output"
tail -f /dev/null
