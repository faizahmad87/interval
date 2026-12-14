import type { Lesson } from "../../types";

export const gitInternals: Lesson = {
  id: "git-internals",
  title: "Git internals: objects and refs",
  summary:
    "Git is a content-addressed store of blobs, trees and commits plus a few movable pointers; once you see that, merge, rebase and reset stop being mysterious.",
  minutes: 6,
  level: "intermediate",
  tags: [
    "git",
    "object store",
    "blob",
    "tree",
    "commit",
    "refs",
    "HEAD",
    "branch",
    "rebase",
    "merge",
    "reset",
    "reflog",
    "cat-file",
    "content-addressable",
    "sha-1",
  ],
  concepts: [
    {
      id: "git-object-model",
      name: "Git object model",
      summary: "Git stores immutable blobs (file contents), trees (directories) and commits (snapshot + parents + metadata), each named by the hash of its content.",
    },
    {
      id: "git-refs-and-head",
      name: "Refs and HEAD",
      summary: "Branches and tags are small files that hold a commit hash; HEAD usually points at the current branch.",
    },
    {
      id: "git-history-rewriting",
      name: "What merge, rebase and reset do to refs",
      summary: "Merge adds a commit with two parents, rebase creates new commits and moves the branch, reset just moves the branch pointer.",
    },
  ],

  intro: `Under the porcelain, Git is two simple things. First, an **object store**: a key-value database where every value is an immutable object (a file's contents, a directory listing, or a commit) and the key is the hash of that content. Second, **refs**: tiny named pointers like \`main\` or \`v1.2.0\` that hold a commit hash.

A commit is a full snapshot (via a tree), not a diff, plus pointers to its parent commits. A branch is just a ref that moves forward when you commit. Almost every Git command either adds objects to the store or moves refs around, and objects are never modified in place.`,

  why: `Most Git anxiety ("did I just lose my work?", "why does rebase change all the hashes?", "what does \`reset --hard\` actually delete?") disappears when you know the model. Objects you created are almost never destroyed immediately; they are just no longer pointed to, and \`git reflog\` can find them.

The model also explains practical behaviour: why branching is instant, why identical files across commits cost no extra space, and why rewriting pushed history causes trouble for collaborators.`,

  explanation: `### The three core object types

| Object | Contains | Analogy |
| --- | --- | --- |
| **blob** | Raw file contents. No filename, no permissions | A file's bytes |
| **tree** | Entries of (mode, type, hash, name) pointing at blobs and subtrees | A directory listing |
| **commit** | One root tree hash, zero or more parent hashes, author, committer, message | A labelled snapshot |

(A fourth type, the annotated **tag** object, holds a target hash plus tagger and message.)

Each object's ID is a hash of its type, size and content: SHA-1 by default, with SHA-256 repositories supported in newer Git versions. Consequences:

- **Identical content is stored once.** Two files with the same bytes, anywhere in history, share a blob.
- **Objects are immutable.** Changing anything produces a new hash, so a new object.
- **A commit hash covers the whole history.** It includes the tree hash and the parent hashes, which include *their* trees and parents, and so on.

\`\`\`mermaid
graph LR
  MAIN["refs/heads/main"] --> C2["commit 81cd31f"]
  HEAD["HEAD"] --> MAIN
  C2 --> C1["commit 0c401bd"]
  C2 --> T2["tree f668e64"]
  C1 --> T1["tree e67968b"]
  T2 --> B2["blob README v2"]
  T2 --> S["tree src (shared)"]
  T1 --> S
  T1 --> B1["blob README v1"]
\`\`\`

The second commit changed only README, so it reuses the unchanged \`src\` tree object.

### Where it lives

Loose objects are zlib-compressed files under \`.git/objects/ab/cdef...\` (first two hex characters as a directory). Periodically, \`git gc\` packs them into \`.git/objects/pack/*.pack\` files, which use delta compression between similar objects. So snapshots are the *logical* model; deltas are a storage optimisation.

### Refs and HEAD

- A **branch** is a file such as \`.git/refs/heads/main\` (or an entry in \`.git/packed-refs\`) containing a commit hash.
- A **tag** lives under \`refs/tags/\`; unlike a branch it doesn't move when you commit.
- **HEAD** is usually a *symbolic* ref: \`ref: refs/heads/main\`. Committing writes a new commit whose parent is the current one, then moves the branch HEAD points to. If HEAD holds a raw hash instead, you're in **detached HEAD** state and new commits aren't on any branch.

### What the history commands really do

- **\`git merge feature\`**: if \`main\` is an ancestor of \`feature\`, it simply moves \`main\` forward (**fast-forward**). Otherwise it creates a new commit with **two parents** and moves \`main\` to it. Existing commits are untouched.
- **\`git rebase main\`** (on \`feature\`): for each commit unique to \`feature\`, it replays the change on top of \`main\`, creating **new commits** with new parents and therefore new hashes, then moves \`feature\` to the last one. The old commits still exist, unreferenced.
- **\`git reset <commit>\`**: moves the current branch ref to \`<commit>\`. \`--soft\` stops there; \`--mixed\` (default) also resets the index; \`--hard\` also overwrites the working tree. Only \`--hard\` can destroy *uncommitted* work.

Every time a ref moves, Git records the old and new values in the **reflog** (\`.git/logs/\`). Unreachable objects are only pruned by garbage collection, and by default reflog entries keep things reachable for roughly 30 to 90 days.`,

  deepDives: [
    {
      title: "The index (staging area) is a tree in waiting",
      body: `The **index** (\`.git/index\`) is a binary file listing every tracked path with its blob hash, mode and cached stat information. \`git add\` does two things: writes the file's contents as a blob into the object store, and updates the path's entry in the index.

\`git commit\` then turns the index into tree objects (\`git write-tree\`), creates a commit object pointing at the root tree and the current HEAD commit (\`git commit-tree\`), and moves the branch (\`git update-ref\`). You can perform each step with those plumbing commands yourself.

This is why \`git add\`-ing a file and then editing it again leaves two versions: the staged blob in the index and the modified file in the working tree. It's also why \`git status\` compares three things: HEAD's tree, the index, and the working directory.`,
    },
  ],

  example: {
    title: "Walking a commit with git cat-file",
    body: `In a fresh repository with \`README.md\` and \`src/app.js\` committed:

\`\`\`bash
$ cat .git/HEAD
ref: refs/heads/main
$ cat .git/refs/heads/main
0c401bd238409b8ec387094e0288f1ba37945e26

$ git cat-file -t 0c401bd
commit
$ git cat-file -p 0c401bd
tree e67968bfc2d22af99ea087a661a5f119b1e7cce4
author Ada Lovelace <ada@example.com> 1735689600 +0000
committer Ada Lovelace <ada@example.com> 1735689600 +0000

Initial commit

$ git cat-file -p e67968b
100644 blob ce013625030ba8dba906f756967f9e9ca394464a	README.md
040000 tree d147b77712efd2da9d7b3619f3c2782e3a81c587	src

$ git cat-file -p ce01362
hello

$ echo "hello" | git hash-object --stdin
ce013625030ba8dba906f756967f9e9ca394464a
\`\`\`

The blob hash depends only on the content: any Git repository anywhere that stores a file containing \`hello\\n\` uses that same blob ID. The root commit has no \`parent\` line; the next commit would have \`parent 0c401bd...\`.

Now undo a commit and get it back:

\`\`\`bash
$ git reset --hard HEAD~1
$ git reflog
0c401bd HEAD@{0}: reset: moving to HEAD~1
81cd31f HEAD@{1}: commit: Expand README
$ git reset --hard 81cd31f   # the commit object was never deleted
\`\`\``,
  },

  scenario: {
    title: "The force-push that 'deleted' a week of work",
    body: `An engineer rebased a long-lived shared branch onto \`main\` and force-pushed. A colleague who had pushed two commits to that branch earlier in the day found them gone from the remote.

**What happened:** the rebase created new commits from the engineer's *local* copy of the branch, which didn't include the colleague's commits. The force-push then moved the remote ref to the new tip. Nothing was deleted from anyone's object store; the colleague's commits were simply no longer reachable from the remote branch.

**The fix:** the colleague still had the commits locally (also findable via \`git reflog\`) and cherry-picked them onto the new branch tip. The team then switched to \`git push --force-with-lease\`, which refuses to overwrite the remote ref if it has moved since you last fetched, and agreed not to rebase shared branches.`,
  },

  misconceptions: [
    {
      myth: "Git stores each commit as a diff against the previous one.",
      reality:
        "Logically each commit points to a full snapshot (a tree). Pack files use delta compression for storage, but that is an implementation detail invisible to the object model.",
    },
    {
      myth: "A branch is a copy of the code or a series of commits.",
      reality:
        "A branch is a ref: a file containing one commit hash. The 'series' is just following parent pointers from that commit.",
    },
    {
      myth: "`git reset --hard` or a rebase permanently deletes the old commits.",
      reality:
        "They only move refs. The old commits stay in the object store and are reachable via the reflog until garbage collection prunes them, typically weeks later. Uncommitted changes, however, are lost.",
    },
  ],

  questions: [
    {
      id: "git-internals-q1",
      type: "mcq",
      conceptId: "git-object-model",
      prompt: "Why does rebasing a branch change the hash of every rebased commit, even when the file changes are identical?",
      options: [
        {
          text: "Rebase re-compresses objects with a different algorithm.",
          explanation:
            "Compression is a storage detail and doesn't affect object IDs, which are computed from uncompressed content.",
        },
        {
          text: "Each new commit has a different parent (and usually a different tree), and both are part of the hashed content.",
          explanation:
            "Correct. A commit's hash covers its tree, parents, author, committer and message. A new parent alone guarantees a new hash.",
        },
        {
          text: "Git adds a random nonce to each commit to prevent collisions.",
          explanation:
            "Git object IDs are deterministic; the same content always yields the same hash.",
        },
        {
          text: "Rebase converts commits from snapshots into diffs.",
          explanation:
            "Commits are always snapshots. Rebase computes diffs to replay them, but stores new snapshot commits.",
        },
      ],
      answer: 1,
    },
    {
      id: "git-internals-q2",
      type: "truefalse",
      conceptId: "git-refs-and-head",
      prompt: "Creating a new branch in Git copies the files of the current commit into a new location in `.git`.",
      answer: false,
      explanation:
        "False. Creating a branch writes a small ref containing a commit hash. No objects are copied, which is why branching is instant regardless of repository size.",
    },
    {
      id: "git-internals-q3",
      type: "scenario",
      conceptId: "git-history-rewriting",
      prompt:
        "You ran `git reset --hard HEAD~3` on your local feature branch and realise you needed those three commits. You haven't run `git gc`. What do you do?",
      options: [
        {
          text: "They're gone; reconstruct the changes from memory.",
          explanation:
            "Reset only moved the branch ref. The commit objects still exist.",
        },
        {
          text: "Run `git reflog`, find the hash from before the reset, and `git reset --hard <hash>`.",
          explanation:
            "Correct. The reflog recorded the previous position of HEAD; moving the branch back restores everything.",
        },
        {
          text: "Run `git revert HEAD~3..HEAD`.",
          explanation:
            "Revert creates new commits that undo changes; it doesn't restore commits that are no longer on the branch.",
        },
        {
          text: "Run `git fsck --full` and re-clone the repository.",
          explanation:
            "Re-cloning fetches only what the remote has; unpushed commits would be lost for good.",
        },
      ],
      answer: 1,
    },
    {
      id: "git-internals-q4",
      type: "short",
      conceptId: "git-history-rewriting",
      prompt: "Describe what happens to refs and objects in a non-fast-forward `git merge feature` on `main`.",
      reference:
        "Git builds a merged tree, writes it as a new tree object, and creates a new commit object with two parents: the old tip of `main` and the tip of `feature`. It then moves the `main` ref to that new commit. No existing commit is modified and `feature` does not move.",
      keyPoints: [
        "New merge commit with two parents",
        "Only the current branch ref moves",
        "Existing commits are unchanged",
      ],
    },
  ],

  takeaways: [
    "Git is a content-addressed store of immutable blobs, trees and commits plus movable refs.",
    "A commit is a snapshot (root tree) with parent pointers; its hash covers the entire history behind it.",
    "Branches and HEAD are just pointers; creating a branch writes a single hash.",
    "Merge adds a commit, rebase creates replacement commits, reset moves a ref; none of them mutate existing objects.",
    "Use `git reflog` to recover from a bad reset or rebase, and `--force-with-lease` instead of `--force`.",
  ],
};
