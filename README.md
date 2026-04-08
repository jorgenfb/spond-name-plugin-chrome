# SpondFaces Extension

## Purpose

This project is a Chrome extension designed to help sports coaches and assistants quickly learn the names and faces of their team members.

When joining a new team, it can be challenging to learn everyone's name quickly. [Spond](https://spond.com/) is a service used for managing sports teams and activities, providing a member list that often includes profile images. 

Instead of manually studying the team list, this extension leverages the names and images from the Spond member list directly within the browser. It provides interactive games—such as flashcards and multiple-choice quizzes—to make learning the names and faces of the players fun, easy, and effective.

## Technical Details

To avoid having to rediscover the inner workings of Spond's UI, here is some crucial information concerning its page structure and extension architecture.

### Extension Architecture
1. **Content Script** — Scrapes member names and images from the Spond member list DOM.
2. **Popup** — Provides a quick access button and a stats overview.
3. **Game Overlay** — A full-screen overlay injected into the page containing the learning game modes.
4. **Storage** — Uses Chrome storage (`chrome.storage.local`) with per-group records so member lists, hidden/included settings, and learning stats stay separate across groups.

### DOM Structure & Scraping Logic
When scraping the member list on Spond, the following CSS selectors are used:
- **Member Names**: `div[name="person-name"]`
- **Profile Images**: `.MuiAvatar-img` (extract the `src` attribute)
- **Fallback for missing images**: `.MuiAvatar-root` (extract the text content which provides their initials)
