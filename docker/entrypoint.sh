#!/bin/bash
set -e

echo "Starting Legal Cowork Sandbox..."

# Start OpenCode server in background
echo "Starting OpenCode server on port 4096..."
opencode server --port 4096 --host 0.0.0.0 &

# Wait for server to be ready
echo "Waiting for OpenCode server to be ready..."
max_attempts=30
attempt=0

while [ $attempt -lt $max_attempts ]; do
    if curl -s http://localhost:4096/health > /dev/null 2>&1; then
        echo "OpenCode server is ready!"
        break
    fi
    attempt=$((attempt + 1))
    sleep 1
done

if [ $attempt -eq $max_attempts ]; then
    echo "Warning: OpenCode server may not be fully ready"
fi

# Keep container running
echo "Sandbox is running. Workspace: /workspace, Output: /output"
tail -f /dev/null
