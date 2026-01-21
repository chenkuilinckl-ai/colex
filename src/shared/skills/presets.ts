/**
 * Skill Presets - Pre-configured skill templates from Anthropic's skills repository
 * Source: https://github.com/anthropics/skills
 */

export interface SkillPreset {
  id: string
  name: string
  description: string
  icon: string
  category: 'file' | 'coding' | 'writing' | 'design' | 'general'
  content: string
  triggers: {
    keywords: string[]
    fileTypes?: string[]
  }
}

export const SKILL_PRESETS: SkillPreset[] = [
  // ============ File Processing Skills ============
  {
    id: 'preset-pdf',
    name: 'PDF Processing',
    description: 'Read, extract, and generate PDF documents using Python libraries and CLI tools',
    icon: 'picture_as_pdf',
    category: 'file',
    triggers: {
      keywords: ['pdf', 'PDF', 'extract pdf', 'read pdf', 'create pdf', 'merge pdf', 'split pdf'],
      fileTypes: ['.pdf']
    },
    content: `---
name: pdf
description: Guide for PDF manipulation using Python libraries and command-line tools
---

# PDF Processing Guide

## Overview
Essential PDF processing operations using Python libraries and command-line tools.

## Libraries

### pypdf (Basic Operations)
- Merge multiple PDFs
- Split documents into pages
- Extract and manipulate metadata
- Rotate pages

### pdfplumber (Text & Table Extraction)
- Text extraction with layout preservation
- Table identification and extraction
- Convert tables to Excel with pandas

### reportlab (PDF Creation)
- Create single-page documents
- Generate multi-page reports
- Apply styled content and formatting

## Command-Line Tools

### pdftotext
Extract text from PDFs

### qpdf
Page rotation, linearization, encryption

### pdftk
Merge, split, watermark, form filling

## Common Tasks

### OCR for Scanned Documents
Use pytesseract or ocrmypdf for text extraction from images

### Watermarking
Add text or image watermarks using pypdf or reportlab

### Image Extraction
Extract embedded images from PDF pages

### Password Protection
Add or remove PDF encryption

### Form Filling
See forms.md for PDF form completion instructions

## Quick Reference

| Task | Tool |
|------|------|
| Read text | pdfplumber |
| Merge files | pypdf |
| Create PDF | reportlab |
| Extract tables | pdfplumber + pandas |
| OCR | pytesseract |
| CLI operations | qpdf, pdftk |
`
  },
  {
    id: 'preset-docx',
    name: 'DOCX Processing',
    description: 'Create, edit, and analyze Word documents with tracked changes and formatting',
    icon: 'description',
    category: 'file',
    triggers: {
      keywords: ['docx', 'word', 'Word document', 'document', '.docx', 'word file'],
      fileTypes: ['.docx', '.doc']
    },
    content: `---
name: docx
description: Professional document operations for .docx files
---

# DOCX Document Processing

## Core Functions
- Document creation and editing
- Analysis and content extraction
- Tracked changes management
- Comments handling
- Formatting preservation

## Workflow Decision Tree

### Reading/Analyzing
- Use text extraction via pandoc
- Or access raw XML for complex features (comments, embedded media)

### Creating New Documents
1. Read docx-js documentation
2. Build with JavaScript/TypeScript components
3. Export via Packer

### Editing Existing Documents
1. Unpack the document
2. Use Python Document library for manipulation
3. Repack the document

### Redlining Workflow (Legal/Academic/Business)
- Make minimal, precise edits in batches of 3-10 changes
- Preserve original runs for unchanged text
- Systematic implementation and verification

## Document Conversion
Two-step process:
1. Convert DOCX to PDF
2. Convert PDF to JPEG for visual analysis

## Dependencies
- pandoc
- docx npm package
- LibreOffice
- Poppler utilities
- defusedxml

## Best Practices
- Read full documentation before proceeding
- Preserve original formatting when editing
- Use tracked changes for collaborative documents
`
  },
  {
    id: 'preset-xlsx',
    name: 'Excel Processing',
    description: 'Create, edit, and analyze spreadsheets with formulas and formatting',
    icon: 'table_chart',
    category: 'file',
    triggers: {
      keywords: ['xlsx', 'excel', 'spreadsheet', 'Excel', '.xlsx', 'workbook', 'csv'],
      fileTypes: ['.xlsx', '.xls', '.csv']
    },
    content: `---
name: xlsx
description: Excel spreadsheet operations with formulas, formatting, and data analysis
---

# Excel Spreadsheet Processing

## Capabilities
- Create new spreadsheets with formulas and formatting
- Read and analyze data
- Modify existing spreadsheets while preserving formulas
- Recalculate formulas across files

## Critical Requirements

### Zero Formula Errors
All Excel deliverables must contain ZERO formula errors:
- #REF!
- #DIV/0!
- #VALUE!
- #N/A
- #NAME?

### Use Formulas Over Hardcoding
Always use Excel formulas instead of calculating values in Python and hardcoding them. This ensures the spreadsheet remains dynamic and updateable.

## Financial Model Standards

### Color Coding Conventions
- **Blue text**: User-changeable inputs
- **Black text**: Formulas
- **Green text**: Internal worksheet links
- **Red text**: External file links
- **Yellow backgrounds**: Critical assumptions

### Number Formatting
- Currencies: $#,##0 format
- Percentages: 0.0% format
- Years: Treat as text strings

## Technical Workflow

1. Use pandas for data analysis
2. Use openpyxl for formula work
3. Run recalc.py script to recalculate formulas:
   \`python recalc.py <excel_file> [timeout_seconds]\`

## Documentation Requirements
For hardcoded values, include:
- Data sources
- Dates
- References where applicable
`
  },
  {
    id: 'preset-pptx',
    name: 'PowerPoint Processing',
    description: 'Create and edit presentation slides with layouts and formatting',
    icon: 'slideshow',
    category: 'file',
    triggers: {
      keywords: ['pptx', 'powerpoint', 'PowerPoint', 'presentation', 'slides', '.pptx'],
      fileTypes: ['.pptx', '.ppt']
    },
    content: `---
name: pptx
description: PowerPoint presentation creation and editing
---

# PowerPoint Processing

## Capabilities
- Create new presentations
- Edit existing slides
- Apply layouts and formatting
- Add images, charts, and media
- Manage slide transitions

## Libraries

### python-pptx
Primary library for PowerPoint operations:
- Create slides from templates
- Add text, images, tables, charts
- Modify existing presentations
- Apply themes and styles

## Best Practices

### Slide Design
- Use consistent layouts
- Limit text per slide
- Include visual elements
- Maintain brand consistency

### Content Organization
- Clear hierarchy
- Logical flow
- Supporting visuals
- Speaker notes

### Technical Tips
- Use slide masters for consistency
- Embed fonts for portability
- Optimize image sizes
- Test on target display

## Common Operations

| Task | Method |
|------|--------|
| Create presentation | Presentation() |
| Add slide | slides.add_slide(layout) |
| Add text | shapes.add_textbox() |
| Add image | shapes.add_picture() |
| Add chart | shapes.add_chart() |
`
  },

  // ============ Coding Skills ============
  {
    id: 'preset-frontend-design',
    name: 'Frontend Design',
    description: 'Create distinctive, production-grade frontend interfaces with high design quality',
    icon: 'palette',
    category: 'coding',
    triggers: {
      keywords: ['frontend', 'UI', 'design', 'web design', 'component', 'landing page', 'dashboard', 'React', 'CSS', 'HTML'],
      fileTypes: ['.tsx', '.jsx', '.css', '.html']
    },
    content: `---
name: frontend-design
description: Create distinctive, production-grade frontend interfaces with high design quality. Use when building web components, pages, artifacts, or applications. Generates creative, polished code and UI design that avoids generic AI aesthetics.
---

# Frontend Design Guide

Create distinctive, production-grade frontend interfaces that avoid generic "AI slop" aesthetics. Implement real working code with exceptional attention to aesthetic details and creative choices.

## Design Thinking

Before coding, understand the context and commit to a BOLD aesthetic direction:

### Key Questions
- **Purpose**: What problem does this interface solve? Who uses it?
- **Tone**: Pick an extreme: brutally minimal, maximalist chaos, retro-futuristic, organic/natural, luxury/refined, playful/toy-like, editorial/magazine, brutalist/raw, art deco/geometric, soft/pastel, industrial/utilitarian
- **Constraints**: Technical requirements (framework, performance, accessibility)
- **Differentiation**: What makes this UNFORGETTABLE?

## Implementation Standards

Code must be:
- Production-grade and functional
- Visually striking and memorable
- Cohesive with a clear aesthetic point-of-view
- Meticulously refined in every detail

## Frontend Aesthetics Guidelines

### Typography
Choose fonts that are beautiful, unique, and interesting. Avoid generic fonts like Arial and Inter. Pair a distinctive display font with a refined body font.

### Color & Theme
Commit to a cohesive aesthetic. Use CSS variables for consistency. Dominant colors with sharp accents outperform timid, evenly-distributed palettes.

### Motion
Use animations for effects and micro-interactions. Focus on high-impact moments: one well-orchestrated page load with staggered reveals creates more delight than scattered micro-interactions.

### Spatial Composition
Unexpected layouts. Asymmetry. Overlap. Diagonal flow. Grid-breaking elements. Generous negative space OR controlled density.

### Visual Details
Create atmosphere and depth. Apply creative forms like gradient meshes, noise textures, geometric patterns, layered transparencies, dramatic shadows, decorative borders.

## Avoid
- Generic AI-generated aesthetics
- Overused fonts (Inter, Roboto, Arial)
- Cliched color schemes (purple gradients on white)
- Predictable layouts and patterns
- Cookie-cutter design lacking character

Remember: Claude is capable of extraordinary creative work. Commit fully to a distinctive vision.
`
  },
  {
    id: 'preset-mcp-builder',
    name: 'MCP Builder',
    description: 'Guide for creating MCP servers that enable LLMs to interact with external services',
    icon: 'extension',
    category: 'coding',
    triggers: {
      keywords: ['MCP', 'Model Context Protocol', 'MCP server', 'tool integration', 'API integration'],
      fileTypes: ['.ts', '.py']
    },
    content: `---
name: mcp-builder
description: Guide for creating high-quality MCP (Model Context Protocol) servers that enable LLMs to interact with external services through well-designed tools.
---

# MCP Server Development Guide

## Overview
Create MCP (Model Context Protocol) servers that enable LLMs to interact with external services through well-designed tools.

## High-Level Workflow

### Phase 1: Deep Research and Planning

#### API Coverage vs. Workflow Tools
Balance comprehensive API endpoint coverage with specialized workflow tools. When uncertain, prioritize comprehensive API coverage.

#### Tool Naming and Discoverability
Use consistent prefixes (e.g., \`github_create_issue\`, \`github_list_repos\`) and action-oriented naming.

#### Context Management
Design tools that return focused, relevant data. Support pagination where applicable.

#### Error Messages
Error messages should guide agents toward solutions with specific suggestions and next steps.

### Phase 2: Implementation

#### Recommended Stack
- **Language**: TypeScript (recommended) or Python
- **Transport**: Streamable HTTP for remote servers, stdio for local servers

#### Tool Implementation
For each tool, define:
- **Input Schema**: Use Zod (TypeScript) or Pydantic (Python)
- **Output Schema**: Define structured data formats
- **Tool Description**: Concise summary with parameter descriptions
- **Annotations**: readOnlyHint, destructiveHint, idempotentHint, openWorldHint

### Phase 3: Review and Test

#### Code Quality
- No duplicated code (DRY principle)
- Consistent error handling
- Full type coverage
- Clear tool descriptions

#### Testing
- TypeScript: \`npm run build\` then MCP Inspector
- Python: \`python -m py_compile\` then MCP Inspector

### Phase 4: Create Evaluations

Create 10 evaluation questions that are:
- Independent and read-only
- Complex (requiring multiple tool calls)
- Realistic and verifiable
- Stable (answer won't change)

## Reference Documentation
- MCP Protocol: modelcontextprotocol.io
- TypeScript SDK: github.com/modelcontextprotocol/typescript-sdk
- Python SDK: github.com/modelcontextprotocol/python-sdk
`
  },
  {
    id: 'preset-webapp-testing',
    name: 'Web App Testing',
    description: 'Automation and testing toolkit for web applications using Playwright',
    icon: 'bug_report',
    category: 'coding',
    triggers: {
      keywords: ['testing', 'test', 'playwright', 'automation', 'e2e', 'end-to-end', 'browser testing'],
      fileTypes: ['.test.ts', '.spec.ts', '.test.js']
    },
    content: `---
name: webapp-testing
description: Automation and testing toolkit for local web applications through native Python Playwright scripts
---

# Web Application Testing Toolkit

## Overview
Enables automation and testing of local web applications through native Python Playwright scripts.

## Available Tools
- \`scripts/with_server.py\` - Manage server lifecycles
- Support for multiple concurrent servers
- Always run scripts with \`--help\` first

## Workflow Decision Tree

### Static HTML
Read HTML directly for selectors

### Dynamic Webapps
1. Determine if server is running
2. Follow reconnaissance-then-action pattern
3. Wait for networkidle before inspection

## Critical Best Practices

### Common Mistake
Don't inspect the DOM before waiting for \`networkidle\` on dynamic apps.

### Correct Approach
\`\`\`python
# Always wait for JavaScript to execute
page.wait_for_load_state('networkidle')
\`\`\`

## Recommended Pattern

1. Launch Chromium in headless mode
2. Navigate to target URL
3. Wait for networkidle state
4. Take screenshots or inspect rendered DOM
5. Identify selectors from actual content
6. Execute automation actions

## Example Structure
\`\`\`python
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)
    page = browser.new_page()
    page.goto("http://localhost:3000")
    page.wait_for_load_state('networkidle')

    # Now safe to inspect and interact
    page.screenshot(path="screenshot.png")

    browser.close()
\`\`\`

## Examples Directory
- Element discovery patterns
- Static HTML automation (file:// URLs)
- Console logging capture
`
  },

  // ============ Writing Skills ============
  {
    id: 'preset-doc-coauthoring',
    name: 'Document Coauthoring',
    description: 'Collaborative document authoring and editing assistance',
    icon: 'edit_document',
    category: 'writing',
    triggers: {
      keywords: ['coauthor', 'co-author', 'write together', 'collaborative writing', 'document editing', 'writing assistant'],
      fileTypes: ['.md', '.txt', '.doc', '.docx']
    },
    content: `---
name: doc-coauthoring
description: Collaborative document authoring and editing assistance
---

# Document Coauthoring Guide

## Purpose
Assist with collaborative document creation, editing, and refinement.

## Capabilities
- Draft initial content
- Revise and improve existing text
- Maintain consistent tone and style
- Suggest structural improvements
- Check grammar and clarity

## Best Practices

### Understanding Context
- Understand the document's purpose
- Identify the target audience
- Maintain the author's voice

### Making Edits
- Preserve original intent
- Suggest rather than override
- Explain significant changes
- Track modifications clearly

### Style Guidelines
- Consistent formatting
- Clear paragraph structure
- Logical flow between sections
- Appropriate tone for audience

## Workflow

1. **Review**: Read the entire document first
2. **Understand**: Clarify goals and constraints
3. **Draft/Edit**: Make targeted improvements
4. **Review**: Verify changes maintain coherence
5. **Refine**: Polish final version
`
  },
  {
    id: 'preset-internal-comms',
    name: 'Internal Communications',
    description: 'Professional internal communication and messaging templates',
    icon: 'forum',
    category: 'writing',
    triggers: {
      keywords: ['internal communication', 'memo', 'announcement', 'company email', 'team update', 'internal message'],
      fileTypes: ['.md', '.txt']
    },
    content: `---
name: internal-comms
description: Professional internal communication and messaging templates
---

# Internal Communications Guide

## Purpose
Create clear, professional internal communications for organizations.

## Types of Communications

### Announcements
- Company updates
- Policy changes
- New initiatives
- Leadership messages

### Team Communications
- Project updates
- Meeting summaries
- Status reports
- Action items

### Organizational
- Memos
- Newsletters
- All-hands materials
- Department updates

## Best Practices

### Clarity
- Lead with key message
- Use simple language
- Be concise
- Include clear action items

### Tone
- Professional but approachable
- Positive and constructive
- Respectful of reader's time
- Aligned with company culture

### Structure
- Clear subject line
- Opening context
- Main content
- Call to action
- Next steps

## Templates

### Announcement Template
\`\`\`
Subject: [Clear, specific subject]

Team,

[One sentence summary of news/change]

What's changing:
- [Key point 1]
- [Key point 2]

What this means for you:
[Specific impact and actions]

Timeline:
[Key dates]

Questions? [Contact information]
\`\`\`
`
  },

  // ============ Design Skills ============
  {
    id: 'preset-brand-guidelines',
    name: 'Brand Guidelines',
    description: 'Create and maintain brand identity and style guidelines',
    icon: 'style',
    category: 'design',
    triggers: {
      keywords: ['brand', 'branding', 'brand guidelines', 'style guide', 'brand identity', 'visual identity'],
      fileTypes: ['.md', '.pdf']
    },
    content: `---
name: brand-guidelines
description: Create and maintain brand identity and style guidelines
---

# Brand Guidelines Development

## Purpose
Establish consistent brand identity across all touchpoints.

## Core Elements

### Brand Identity
- Mission and vision
- Brand values
- Brand personality
- Voice and tone

### Visual Identity
- Logo usage and variations
- Color palette (primary, secondary, accent)
- Typography system
- Imagery style

### Application Guidelines
- Digital applications
- Print materials
- Social media
- Merchandise

## Best Practices

### Consistency
- Use approved assets only
- Follow spacing guidelines
- Maintain color accuracy
- Respect clear space

### Flexibility
- Provide variations for different contexts
- Define acceptable modifications
- Include examples of incorrect usage

## Documentation Structure

1. **Brand Overview**
   - Brand story
   - Core values
   - Target audience

2. **Visual Elements**
   - Logo specifications
   - Color codes (HEX, RGB, CMYK)
   - Font families and weights

3. **Usage Guidelines**
   - Do's and don'ts
   - Application examples
   - Templates and resources

4. **Voice and Tone**
   - Writing style
   - Messaging framework
   - Example copy
`
  }
]

// Group presets by category for UI display
export const PRESET_CATEGORIES = {
  file: {
    label: 'File Processing',
    icon: 'folder',
    presets: SKILL_PRESETS.filter(p => p.category === 'file')
  },
  coding: {
    label: 'Coding & Development',
    icon: 'code',
    presets: SKILL_PRESETS.filter(p => p.category === 'coding')
  },
  writing: {
    label: 'Writing & Collaboration',
    icon: 'edit_note',
    presets: SKILL_PRESETS.filter(p => p.category === 'writing')
  },
  design: {
    label: 'Design & Branding',
    icon: 'palette',
    presets: SKILL_PRESETS.filter(p => p.category === 'design')
  }
}

export type PresetCategory = keyof typeof PRESET_CATEGORIES
