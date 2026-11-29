# ZENNEET — PRODUCT EXPANSION ARCHITECTURAL BLUEPRINT & IMPLEMENTATION PLAN

This architectural blueprint outlines the integration of **Five Major Platform Modules** into the existing **`zenneet`** NEET UG CBT practice and test simulation platform.

---

## 1. UPDATED APPLICATION ARCHITECTURE

The application will expand from a single-user test simulator into a collaborative NEET preparation ecosystem.

```
                  +---------------------------------------+
                  |               zenneet                 |
                  |            (App Router)               |
                  +---------------------------------------+
                                     |
       +--------------+--------------+--------------+--------------+
       |              |              |              |              |
       v              v              v              v              v
 +-----------+  +-----------+  +-----------+  +-----------+  +-----------+
 | Dashboard |  | CBT Exam  |  |  Trend    |  | Syllabus  |  |   Study   |
 | & Profile |  | Simulator |  | Analytics |  |  Tracker  |  |   Rooms   |
 +-----------+  +-----------+  +-----------+  +-----------+  +-----------+
       |                                            |              |
       v                                            v              v
 +-----------+                                +-----------+  +-----------+
 | Friend    |                                | Must Do & |  | Realtime  |
 | Duels     |                                | Green Zone|  | Chat      |
 +-----------+                                +-----------+  +-----------+
```

---

## 2. UPDATED NAVIGATION STRUCTURE

The top navigation bar (`Navbar.tsx`) will be expanded with clean, high-contrast tabs:
- **Dashboard / Home**
- **Syllabus Tracker**
- **Trend Analytics**
- **Study Rooms**
- **Challenges / Duels**
- **Profile & Performance** (Must Do / Green Zone)

---

## 3. DATABASE SCHEMA PROPOSAL

All additions will be fully additive and reversible via Supabase migrations, adhering strictly to existing RLS policies and answering security requirements.

1. **`user_profiles`**:
   - `id` (uuid, references `auth.users`)
   - `username` (text, unique)
   - `display_name` (text)
   - `avatar_url` (text)
   - `bio` (text)
   - `created_at` (timestamptz)

2. **`syllabus_progress`**:
   - `id` (uuid, primary key)
   - `user_id` (uuid, references `auth.users`)
   - `subject` (text)
   - `chapter_name` (text)
   - `theory_status` ('not_started' | 'in_progress' | 'completed')
   - `pyq_status` ('not_started' | 'in_progress' | 'completed')
   - `samples_status` ('not_started' | 'in_progress' | 'completed')
   - `updated_at` (timestamptz)

3. **`study_rooms`**:
   - `id` (uuid, primary key)
   - `name` (text)
   - `category` (text)
   - `description` (text)
   - `created_by` (uuid, references `auth.users`)
   - `created_at` (timestamptz)

4. **`study_room_messages`**:
   - `id` (uuid, primary key)
   - `room_id` (uuid, references `study_rooms`)
   - `user_id` (uuid, references `auth.users`)
   - `message` (text)
   - `created_at` (timestamptz)

5. **`friendships`**:
   - `id` (uuid, primary key)
   - `user_id` (uuid, references `auth.users`)
   - `friend_id` (uuid, references `auth.users`)
   - `status` ('pending' | 'accepted' | 'declined')
   - `created_at` (timestamptz)

6. **`mock_challenges`**:
   - `id` (uuid, primary key)
   - `challenger_id` (uuid, references `auth.users`)
   - `challenged_id` (uuid, references `auth.users`)
   - `test_config` (jsonb)
   - `status` ('pending' | 'accepted' | 'completed' | 'declined')
   - `challenger_result` (jsonb)
   - `challenged_result` (jsonb)
   - `winner_id` (uuid, references `auth.users`)
   - `created_at` (timestamptz)

7. **`chapter_performance`**:
   - `id` (uuid, primary key)
   - `user_id` (uuid, references `auth.users`)
   - `chapter_name` (text)
   - `subject` (text)
   - `attempts_count` (int)
   - `correct_count` (int)
   - `accuracy` (numeric)
   - `classification` ('must_do' | 'green_zone' | 'neutral')
   - `updated_at` (timestamptz)

---

## 4. RLS AND SECURITY DESIGN

- **`user_profiles`**: Readable by authenticated users; updatable only by the profile owner (`auth.uid() = id`).
- **`syllabus_progress` & `chapter_performance`**: Strictly isolated per user (`auth.uid() = user_id`).
- **`study_rooms`**: Readable by all authenticated users; creatable by any authenticated user.
- **`study_room_messages`**: Readable and insertable by authenticated participants in the room.
- **`friendships` & `mock_challenges`**: Accessible only by the involved parties (`auth.uid() = user_id OR auth.uid() = friend_id`). Answer keys and results of active challenges are hidden until both participants complete the challenge.

---

## 5. FRONTEND COMPONENT STRUCTURE

- `/src/components/trend/TrendAnalyticsView.tsx`
- `/src/components/syllabus/SyllabusTrackerView.tsx`
- `/src/components/chat/StudyRoomsView.tsx`
- `/src/components/challenges/MockChallengesView.tsx`
- `/src/components/profile/StudentProfileView.tsx`

---

## 6. SERVICE-LAYER ARCHITECTURE

- `/src/services/trendService.ts`
- `/src/services/syllabusService.ts`
- `/src/services/chatService.ts`
- `/src/services/challengeService.ts`
- `/src/services/profileService.ts`

---

## 7. IMPLEMENTATION ROADMAP

- **Phase A**: Student Profile, Authentication Integration, & Persistent Statistics.
- **Phase B**: Interactive NEET Syllabus Tracker (Theory, PYQs, Samples tracking).
- **Phase C**: NEET Trend Analysis & Research (Historical weightage, charts, chapter details).
- **Phase D**: Study Rooms (Realtime text chat and room management).
- **Phase E**: Friend System & Mock Test Challenges (Asynchronous duels and comparison dashboard).

---

## 8. DEPENDENCIES AND RISKS

- **Dependencies**: Supabase Realtime for chat; Chart rendering (reusing Tailwind / CSS charts or lightweight canvas components).
- **Risks**: Realtime connection limits and state sync conflicts. Mitigated by robust reconnection handling and optimistic local state updates.

---

## 9. ACCEPTANCE TESTS FOR EACH MODULE

1. **Profile**: User metadata and test history persist across sessions.
2. **Syllabus**: Theory, PYQs, and Samples statuses update independently and recalculate overall completion.
3. **Trends**: Historical NEET questions are filtered by year and subject without JEE inflation.
4. **Chat**: Realtime messages send and receive instantly within study rooms.
5. **Challenges**: Friend invitation, asynchronous test completion, and side-by-side scorecard comparison function correctly.
