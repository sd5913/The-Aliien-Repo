# Process

## Tools

- **Figma and Notion.** We used Figma for interface prototypes and Notion to record requirements, assign tasks, and organize user feedback. [Project and design resources](../README.md#1-links-and-screenshots)
- **Git, GitHub, and testing.** We used Git branches and GitHub pull requests to collaborate, review changes, and track their history. Node.js, Playwright, and SQL tests covered module logic, browser flows, and database permissions, respectively. [Testing and feedback](../README.md#11-testing-and-feedback)
- **AI tools and model choice.** We used Codex, Doubao Work Mode, and TRAE Agent. We generated prototype mockups with Codex's Astra model and rotated among models for other tasks. We reviewed AI-assisted changes using code review, tests, and user feedback. [Credits and AI usage](../README.md#13-credits-and-ai-usage)
- **Parallel coding and backend setup.** With limited usage quotas, we initially used Codex and Doubao Work Mode in parallel to write code. Their changes became difficult to reconcile in the shared project. For Supabase setup, we asked Doubao for guidance and carried out the steps ourselves, including entering backend API keys and applying other configuration changes.
- **Translation and platform development.** Our instructor Gio's GPT-6.2 Sol model helped us add the poll translation feature. We used TRAE Agent to consolidate localization keys across the codebase. For later platform work, we used Codex to develop the iOS app and Doubao Work Mode to develop the WeChat Mini Program.
- **Image generation and layout.** In our experiments, images from GPT's image model often became blurrier after repeated revisions and fell short of the visual quality we wanted. We used different skills in Doubao Work Mode to generate references based on button layouts in existing apps and refine our own control placement. These experiences shaped how we chose tools for each task.

## Kept

**We kept the vote submission button at the bottom of the screen.** Some mobile testers had trouble finding Submit. The revised layout lets users scroll through options and comments while keeping the button within reach. Device-specific retests are tracked in the [user testing results](../README.md#user-testing-results).

The [corrected PRD v1.6](BothPls%20PRD%20v1.6.md) guides requirements analysis, design, development, testing, and acceptance. Before starting a task, check what the code already supports, what remains to be implemented, and how the change will be accepted. Follow explicit requirement updates or a newly designated PRD version. [PRD version index](PRD.md)

## Rejected

**We rejected the claim that users could resume poll creation drafts across devices.** The earlier PRD marked this feature complete because draft keys included the account ID. The code saves drafts to the current browser's `localStorage`, where the account ID separates drafts for different accounts. The corrected PRD tracks cross-device draft recovery as pending under `DRAFT-01`. [Original Notion snapshot](archive/PRD-v1.6-notion-original.md), [draft implementation](../src/features/polls/utils/drafts.ts), [pending v1.6 requirements](BothPls%20PRD%20v1.6.md#3-%E5%BE%85%E5%AE%9E%E7%8E%B0%E9%9C%80%E6%B1%82%E4%B8%8E%E9%AA%8C%E6%94%B6)

Keep historical documents and the original Notion snapshot for reference. When they differ, use the implementation status and goals in the corrected PRD. Verify implementation against code and tests, and verify releases against deployment and acceptance records for the relevant environment.
