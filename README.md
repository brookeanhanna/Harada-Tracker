# Harada Tracker PWA

A Progressive Web App for tracking goals, pillars, and daily/weekly/monthly/yearly habits using the **Harada Method**, complete with before/after motivation logging, sub-task checklists, calendar color states, PDF backup export, and Firebase sync.

## Features

- **3×3 Harada Grid & Pillars:** Define a central goal, up to 8 pillars, and actions, with copy-forward support from a previous year.
- **Multi-Cadence Tracking:** Daily, weekly, monthly, and yearly views with streaks, rest/skip days, and bank-holiday handling.
- **Habit Lifecycle States:**
  - **Start:** Logs starting motivation and unlocks the habit controls.
  - **Finish:** Records post-session feeling/notes, locks editing, and calculates green (`g`), yellow (`y`), or red (`r`) status.
  - **Restart:** Clears logs, completion, and sub-task checks for a fresh run.
- **Sub-Task Auto-Sync:** Tapping the main habit button toggles all sub-tasks; locking disables controls with clear visual dimming.
- **Calendar & Year Picker:** Month/day status tiles plus a year selector that hides empty past years.
- **Learn Tab:** Built-in guide covering the Harada Method's origins, core pieces, and app workflow.
- **Auth & Persistence:** Full-screen email/password sign-up, sign-in, password reset, and sign-out via Firebase Auth with Firestore sync—plus a local/guest fallback (`localStorage`).
- **PDF Backup & Print Preview:** Export a formatted report/PDF of your grid, habits, and reflections.
- **Light / Dark Theme:** Segmented theme toggle persisted locally.

## Project Structure

```text
├── public/
│   ├── index.html      # App shell, templates, and full-screen auth overlay
│   ├── app.js          # State, rendering, Firebase Auth/Firestore, PDF export
│   ├── styles.css      # Themes, layout, locked-state rules, auth screen styles
│   ├── manifest.json   # PWA metadata
│   └── sw.js           # Service worker for offline caching
├── firebase.json       # Firebase Hosting configuration
└── README.md