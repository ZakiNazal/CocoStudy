<div align="center">

<img src="docs/mark.png" alt="CocoStudy: turn lectures, PDFs and notes into study guides, flashcards and quizzes" width="720" />

# CocoStudy

**Marked up as you learn.**

*An AI-powered, offline-first study companion that turns your lectures, slide decks, PDFs, and notes into interactive study guides, spaced repetition flashcards, customizable quizzes, and a personal AI tutor.*

<br />

[![Live Demo](https://img.shields.io/badge/Live_Demo-cocostudy.vercel.app-0052FF?style=for-the-badge&logo=vercel&logoColor=white)](https://cocostudy.vercel.app/)
[![React 19](https://img.shields.io/badge/React-19-blue?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-38B2AC?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](LICENSE)

### ▶ Video Showcase



https://github.com/user-attachments/assets/3e172e42-03d1-4725-9ffb-9a8c07b17d31

<br />

</div>

<br />

## Highlights

- **Multi-Format Intake**: Drop in PDFs, Word documents (`.docx`), PowerPoint slide decks (`.pptx`), audio recordings, video lectures, or raw pasted text. Audio/video recordings are automatically transcribed.
- **Smart Study Guides**: Structured notes with auto-generated outlines, collapsible section cards, LaTeX math rendering (`KaTeX`), syntax-highlighted code blocks, and AI illustration visualizers.
- **Rich Notes Editor**: Distraction-free editing with dedicated note title synchronization, full formatting toolbar, markdown shortcuts, word counter, and real-time live preview.
- **Spaced Repetition Flashcards**: Algorithmic SuperMemo SM-2 interval scheduler that calculates optimal review times based on four rating grades (*Again*, *Hard*, *Good*, *Easy*).
- **Customizable AI Quizzes**: Generate custom quizzes with your preferred format mix (Multiple Choice, True/False, Essay), selectable question counts, self-evaluations, and instant retry.
- **Grounded AI Tutor**: A focused conversational tutor that answers strictly from your course material, explains complex concepts simply, and challenges your understanding.
- **100% Private & Offline-First**: All data, flashcards, study sets, and progress are stored entirely inside your browser via IndexedDB. Your Gemini API key never leaves your device.

[**cocostudy.space**](https://cocostudy.space)
---

## App Showcase

### 1. Interactive Study Guide (Notes)
Structured study notes with a sticky outline table of contents, collapsible section cards, and one-click visual diagrams.

<img src="docs/screenshots/notes_view.png" alt="CocoStudy Notes View" width="100%" />

<br />

### 2. Rich Notes Editor & Live Preview
Full-featured markdown editor with heading tools, inline formatting, lists, code blocks, section templates, and side-by-side live preview mode.

<img src="docs/screenshots/notes_editor.png" alt="CocoStudy Notes Editor" width="100%" />

<br />

### 3. Spaced Repetition Flashcards
Interactive flashcards with spaced repetition ratings, active recall tracking, and visual mastery bars that update in real-time.

<img src="docs/screenshots/flashcards_view.png" alt="CocoStudy Flashcards Review" width="100%" />

<br />

### 4. Custom Quiz Generator
Customize question types (Multiple Choice, True/False, Essay), adjust question count, get comprehensive explanations for every answer, and retake quizzes with regenerated questions.

<img src="docs/screenshots/quiz_view.png" alt="CocoStudy Quiz View" width="100%" />

<br />

### 5. Grounded AI Tutor
Ask questions, get simpler analogies, test your comprehension, and request practice scenarios from a tutor that has read all your notes.

<img src="docs/screenshots/tutor_view.png" alt="CocoStudy Tutor Chat" width="100%" />

<br />

### 6. Thoughtful Dark Mode
Hand-crafted paper aesthetics and dark mode designed for high contrast and comfortable late-night study sessions.

<img src="docs/screenshots/dark_mode_view.png" alt="CocoStudy Dark Mode" width="100%" />

### Quick Start (No Key Required for Demo)
Open the app and click on the pre-loaded demo study set **Spaced Repetition and the Forgetting Curve** to explore all features instantly without an account or API key.

### Using Your Own Material
For generating new study sets from your own files and lectures, add a Google Gemini API key:
1. Get a free API key from [Google AI Studio](https://aistudio.google.com/).
2. Open **Settings** (bottom-left gear icon) in CocoStudy and paste your key.
3. Your key is stored in your browser's IndexedDB alongside your notes, and is only ever sent to Google's API.

### No Key: the publik Version
[app.cocostudy.space](https://app.cocostudy.space) is the same app with [publik](https://publikhq.com) built in. You sign in with publik and the AI runs on your publik plan, with no Gemini key. Your own key still works there: **Settings → AI → My own key**. Video files and scanned PDFs need your own key.

## Local Development

### Prerequisites
- **Node.js**: v18.0.0 or higher
- **npm** or **pnpm** / **yarn**

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/ZakiNazal/CocoStudy.git
cd CocoStudy

# 2. Install dependencies
npm install

# 3. Start the development server
npm run dev
```

Visit `http://localhost:5173` in your browser.

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts Vite local development server |
| `npm run dev:publik` | Starts the publik version on port 5174, with a stand-in for publik |
| `npm test` | Runs Vitest unit test suite |
| `npm run build` | Type-checks with `tsc` and creates production bundle |
| `npm run preview` | Previews the production build locally |

## How Spaced Repetition Works

CocoStudy implements an adaptive SM-2 spaced repetition algorithm:

- **Ease Factor**: Each card starts with an ease factor of `2.5` that dynamically adjusts between `1.3` and `2.8` based on your recall speed and accuracy.
- **Interval Growth**: Successful reviews lengthen intervals exponentially; lapses reset the card to a 10-minute learning step.
- **Colour Mastery Progress**:

| Color | Status | Description |
| :--- | :--- | :--- |
| **Bare Graphite** | Unseen | Card has not been reviewed yet |
| **Pink** | Learning | Card was recently failed or is in the initial learning phase |
| **Yellow** | In Review | Card is scheduled with increasing daily intervals |
| **Green** | Mastered | Card has reached long-term memory mastery (interval ≥ 21 days) |

---

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite
- **Styling**: Tailwind CSS v4, Vanilla CSS Custom Properties
- **Typography**: Bricolage Grotesque (display and body), Martian Mono (code and data)
- **Document Processing**: `mammoth` (DOCX), `jszip` (PPTX), Native PDF text extraction, Web Audio API
- **Markdown & Math**: `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex`, `KaTeX`
- **Database & Storage**: `idb` (IndexedDB browser database)
- **AI Models**: Google Gemini via `@google/genai` (`gemini-3.5-flash` for text, `gemini-3.1-flash-image` for illustrations)
- **Testing**: Vitest (156 unit tests)

## Privacy & Data Sovereignty

- **Zero Cloud Tracking**: All study sets, notes, flashcards, folders, and statistics reside in your browser's IndexedDB.
- **Full Data Portability**: Export your complete library as a JSON backup at any time from Settings, or import previously saved backups.
- **Direct API Communication**: On cocostudy.space, AI calls go directly to Google's API with your personal key, with no server in between. On app.cocostudy.space they go through publik instead; the [privacy page](https://cocostudy.space/privacy.html#publik) lists what is sent.

---

## License

Distributed under the MIT License. See [`LICENSE`](LICENSE) for more details.
