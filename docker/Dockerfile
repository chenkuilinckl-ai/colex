FROM ubuntu:22.04

# Prevent interactive prompts
ENV DEBIAN_FRONTEND=noninteractive

# Install base packages
RUN apt-get update && apt-get install -y \
    curl \
    git \
    python3 \
    python3-pip \
    build-essential \
    ca-certificates \
    gnupg \
    && rm -rf /var/lib/apt/lists/*

# Install Node.js 20 LTS
RUN mkdir -p /etc/apt/keyrings \
    && curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg \
    && echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_20.x nodistro main" | tee /etc/apt/sources.list.d/nodesource.list \
    && apt-get update \
    && apt-get install -y nodejs \
    && rm -rf /var/lib/apt/lists/*

# Install Python packages for legal document processing
RUN pip3 install --no-cache-dir \
    pandas \
    openpyxl \
    python-docx \
    PyPDF2 \
    pdfplumber \
    reportlab \
    translate \
    xlsxwriter \
    Pillow

# Install OpenCode CLI (provides the 'opencode' command)
RUN npm install -g opencode-ai

# Create workspace and output directories
WORKDIR /workspace
RUN mkdir -p /output

# Create non-root user for security
RUN useradd -m -s /bin/bash cowork \
    && chown -R cowork:cowork /workspace /output

# Switch to non-root user
USER cowork

# Expose OpenCode server port
EXPOSE 4096

# Copy and set entrypoint
COPY --chown=cowork:cowork entrypoint.sh /entrypoint.sh
USER root
RUN chmod +x /entrypoint.sh
USER cowork

ENTRYPOINT ["/entrypoint.sh"]
