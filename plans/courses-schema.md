# Proposal: course schema

Status: phases 1 to 3 of "Suggested order" implemented on 2026-12-12 (API only, no pages). Test tables exist (src/db/test-schema.ts); no test endpoints or pages yet.

## Idea

A **course** is its own content: modules and lessons that people write, edit or generate. An uploaded PDF is only one **source** a course can be built from. Lesson text is copied into the course, so reprocessing or deleting a document never breaks a published course.

## Overview

```mermaid
erDiagram
  subjects ||--o{ courses : has
  courses }o--o{ categories : "course_categories"
  courses ||--o{ modules : has
  courses ||--o{ lessons : has
  modules |o--o{ lessons : groups
  courses ||--o{ course_sources : "built from"
  documents |o--o{ course_sources : "can be"
  lessons ||--o{ lesson_sources : cites
  course_sources ||--o{ lesson_sources : ""
  course_lists ||--o{ course_list_items : contains
  courses ||--o{ course_list_items : ""
```

## Organising courses

| Concept | Question it answers | How many per course | Example |
|---|---|---|---|
| Subject | What is being taught? | exactly one | Macedonian language |
| Difficulty | How hard is it? | exactly one | `beginner`, `intermediate`, `advanced` |
| Grade | Which school year? | optional | 4 |
| Category | Where else should it show up? | any number | Primary school, Exam preparation |

Difficulty and grade are separate on purpose: a course for adults has a difficulty but no grade.

## Tables: courses and content (phase 1)

| Table | Columns |
|---|---|
| `subjects` | id, name, slug (unique) |
| `categories` | id, name, slug (unique), parentId (nullable, for subcategories) |
| `courses` | id, slug (unique), title, description, subjectId, difficulty, grade (nullable), language, status (`draft`, `published`, `archived`), coverUrl, createdAt, updatedAt |
| `course_categories` | courseId, categoryId (primary key on both) |
| `modules` | id, courseId, title, position |
| `lessons` | id, courseId, moduleId (nullable), title, content (Markdown), position, createdAt, updatedAt |
| `course_sources` | id, courseId, type (`document`, `url`, `text`), title, documentId (nullable), url (nullable), text (nullable) |
| `lesson_sources` | id, lessonId, courseSourceId, sectionId (nullable), pageStart, pageEnd |

- Deleting a course removes its modules, lessons and sources.
- Deleting a document or section sets `documentId` or `sectionId` to null. The lesson keeps its text.
- Modules are optional, so a short course can be a plain list of lessons.
- A new source type (video, audio) only needs a new `type` value and perhaps a column.

## Tables: following (phase 2)

I read "follow a course list" as: a user follows an ordered list of courses, such as "4th grade, all subjects".

| Table | Columns |
|---|---|
| `course_lists` | id, slug, title, description, ownerId (null for official lists), isPublic |
| `course_list_items` | listId, courseId, position |
| `list_follows` | userId, listId, followedAt |
| `enrollments` | userId, courseId, startedAt, completedAt |
| `lesson_progress` | userId, lessonId, completedAt |

**Prerequisite:** user accounts. `better-auth` is in the project but has no database configured, so it needs the Drizzle adapter and its user tables first.

## Tables: tests

Tests are essay answers only.

| Table | Columns |
|---|---|
| `tests` | courseId, lessonId (null for a whole-course test), title, status, passingScore (%), reviewThreshold, timeLimitMinutes |
| `questions` | testId, prompt, modelAnswer, gradingGuide, minWords, maxWords, points, position, origin, model, lessonSourceId |
| `question_criteria` | questionId, name, description, maxPoints (the essay rubric) |
| `test_attempts` | testId, userId, status (`in_progress`, `submitted`, `needs_review`, `graded`), score, maxScore, passed |
| `attempt_answers` | textAnswer, suggestedPoints, suggestedFeedback, model, aiConfidence, needsReview, reviewReason, pointsAwarded, feedback, gradedBy (`ai`, `teacher`), gradedByUserId, gradedAt |
| `answer_scores` | answerId, criterionId, suggestedPoints, points, comment |

Grading: the model suggests points, feedback and a confidence. At or above the test's `reviewThreshold` (default 0.8) the suggestion becomes the final score. Below it the answer is flagged and waits for a teacher. `passed` stays empty until every answer is graded.

## From your textbook to a course

| Textbook | Course |
|---|---|
| The document | a `course_sources` row of type `document` |
| Subject and grade | Macedonian language, 4 |
| Top-level title | a lesson |
| Its subtitles and text | headings inside the lesson content |

The import creates a **draft** to review. The book has over 100 top-level titles and some noise, such as cover pages and a quiz, so someone should remove and group lessons before publishing.

## Suggested order

1. Phase 1 tables and CRUD.
2. "Create draft course from document" action.
3. Login, then lists, enrolment and progress.
4. Tests.

## Decisions for you

The proposal assumes the answer in brackets.

1. Who creates courses? (Only admins or teachers. Users follow them.)
2. Is "follow a list" right, or do users only follow single courses? (Lists and single courses.)
3. One language per course? (Yes. A translation is a separate course.)
4. Should subjects and categories be fixed lists that admins manage? (Yes.)
