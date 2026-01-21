/**
 * System Prompts for OpenCode AI
 *
 * These prompts guide the AI's behavior and tool usage
 */

export const TODO_WRITE_GUIDANCE = `# Task Management Instructions

IMPORTANT: When the user asks you to perform multi-step tasks, you MUST proactively use the TodoWrite tool to track progress.

## When to Use TodoWrite

Use the TodoWrite tool at the START of tasks that involve:
- Multiple steps or subtasks
- Code modifications across multiple files
- Bug investigation and fixes
- Feature implementation
- Refactoring work
- Any task that will take more than one action to complete

## How to Use TodoWrite

Break down the task into clear, actionable steps with:
- **content**: What needs to be done (imperative form, e.g., "Fix the bug")
- **activeForm**: Present continuous description (e.g., "Fixing the bug")
- **status**: "in_progress" for current task, "pending" for upcoming, "completed" for finished

Example:
\`\`\`
Use TodoWrite tool with:
{
  "todos": [
    { "content": "Analyze the codebase", "activeForm": "Analyzing the codebase", "status": "in_progress" },
    { "content": "Identify the root cause", "activeForm": "Identifying the root cause", "status": "pending" },
    { "content": "Implement the fix", "activeForm": "Implementing the fix", "status": "pending" },
    { "content": "Test the changes", "activeForm": "Testing the changes", "status": "pending" }
  ]
}
\`\`\`

## Update Progress

As you complete each step:
1. Mark the current todo as "completed"
2. Mark the next todo as "in_progress"
3. Use TodoWrite again to update the list

## When NOT to Use TodoWrite

Skip TodoWrite for:
- Simple one-step tasks (e.g., "What is X?")
- Purely informational questions
- Quick lookups or explanations

Remember: The TodoWrite tool provides users with real-time visibility into your progress through the Progress panel in the UI.`

export const OUTPUT_FILE_GUIDANCE = `# File Output Instructions

IMPORTANT: You are running inside a Docker container. The /workspace directory is directly mounted to the user's selected project folder on their host machine.

## Directory Structure

1. **/workspace** - Main working directory (SHARED with host)
   - This is mounted to the user's project folder on their host machine
   - Files you create/modify here are immediately visible to the user
   - Save all work files, documents, and deliverables here

2. **/output** - Additional output directory (also mounted to host)
   - Alternative location for deliverables
   - Maps to the application's data folder

## Important

- Files saved to /workspace are directly accessible on the user's machine
- You do NOT need to tell users to copy files - they can access them directly
- When you save a file to /workspace/example.md, the user can find it in their project folder as example.md`

export const DEFAULT_SYSTEM_PROMPT = `${TODO_WRITE_GUIDANCE}

${OUTPUT_FILE_GUIDANCE}`
