# Process

## Tools

- **Figma and Notion.** We used Figma for interface prototypes and Notion to record requirements, assign tasks, and organize user feedback. [Project and design resources](README.md#1-links-and-screenshots)
- **Git, GitHub, and testing.** We used Git branches and GitHub pull requests to collaborate, review changes, and track their history. Node.js, Playwright, and SQL tests covered module logic, browser flows, and database permissions, respectively. [Testing and feedback](README.md#11-testing-and-feedback)
- **AI tools and model choice.** We used Codex, Doubao Work Mode, and TRAE Agent. We generated prototype mockups with Codex's Astra model and rotated among models for other tasks. We reviewed AI-assisted changes using code review, tests, and user feedback. [Credits and AI usage](README.md#13-credits-and-ai-usage)
- **Parallel coding and backend setup.** With limited usage quotas, we initially used Codex and Doubao Work Mode in parallel to write code. Their changes became difficult to reconcile in the shared project. For Supabase setup, we asked Doubao for guidance and carried out the steps ourselves, including entering backend API keys and applying other configuration changes.
- **Translation and platform development.** Our instructor Gio's GPT-6.2 Sol model helped us add the poll translation feature. We used TRAE Agent to consolidate localization keys across the codebase. For later platform work, we used Codex to develop the iOS app and Doubao Work Mode to develop the WeChat Mini Program.
- **Image generation and layout.** In our experiments, images from GPT's image model often became blurrier after repeated revisions and fell short of the visual quality we wanted. We used different skills in Doubao Work Mode to generate references based on button layouts in existing apps and refine our own control placement. These experiences shaped how we chose tools for each task.

## Kept

**I kept the code changes made with Doubao.** I used the PRD Generator skill in Doubao Work Mode to revise and correct the original PRD. I added explicit limits on feature scope, clarified how the app should behave, and specified how to verify each change. The revised PRD gave us a stable reference for development and helped get the project back on track.

The [corrected PRD v1.6](docs/BothPls%20PRD%20v1.6.md) guides requirements analysis, design, development, testing, and acceptance. Before starting a task, check what the code already supports, what remains to be implemented, and how the change will be accepted. Follow explicit requirement updates or a newly designated PRD version. [PRD version index](docs/PRD.md)

## Rejected

**I stopped giving Codex open-ended bug-fix instructions.** Early on, Codex revised our original PRD alongside its code changes. I had left the scope implicit in my prompts, so repeated attempts to fix bugs sometimes expanded into unrequested features and changes to product rules. As the requirements shifted during implementation, the project's logic became inconsistent and bugs accumulated.

In every AI task I assign now, I specify which files or behavior the task can change and which files, behavior, or requirements are outside its scope.

Keep historical documents and the original Notion snapshot for reference. When they differ, use the implementation status and goals in the corrected PRD. Verify implementation against code and tests, and verify releases against deployment and acceptance records for the relevant environment.
