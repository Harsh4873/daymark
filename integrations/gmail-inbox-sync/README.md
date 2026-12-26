# Emails to Inbox tasks

A Google Apps Script that adds a task to Daymark's Inbox list whenever a sender you choose emails you. It runs on a timer in your own Google account. It needs the owner sync, so it only works for the site owner.

If you already run it from Slate, leave it alone. Daymark reads the same lists, and the function keeps its old name so the timer still finds it.

## What it does

- Every few minutes it looks for mail from that sender in the last 14 days, Spam included.
- Each new message becomes one task. The title is the subject. The notes hold the start of the message and a link back to it in Gmail.
- The task is due the day it was added, unless you turn that off.
- A message never turns into two tasks. Checking off or deleting the task doesn't bring it back.

The script writes to Firestore with your own Google sign-in, which works because that account owns the Firebase project. The security rules stay closed to everyone else.

## Set it up

1. At [script.google.com](https://script.google.com), signed in to the account that owns the Firebase project, make a new project. Paste `Code.gs` over the file that is there.
2. Fill in two values at the top. `WATCH_SENDER` is the address whose mail should become tasks. `SLATE_UID` is the Firebase Auth UID of the account you sign in to Daymark with, from Firebase Console > Authentication > Users.
3. In Project Settings, turn on "Show appsscript.json manifest file in editor", then paste `appsscript.json` over that file.
4. In the same place, set your own time zone. It decides which day counts as today.
5. Pick `syncWatchedSenderToSlate` in the toolbar and press Run. Approve the Gmail and Google Cloud permissions.
6. Open Executions. A line like `Email sync: 2 created, ...` means it worked. If it says 0 threads matched, run `diagnoseGmailSync` and check that the mail really is in this account.
7. Under Triggers, add a time-driven trigger for `syncWatchedSenderToSlate`, every 5 or 10 minutes.

## If the mail goes to another account

- Forward it. In the other mailbox, add the owner account as a forwarding address, then make a filter that forwards only that sender.
- If forwarding is blocked, run the script in the other account and give that account the Cloud Datastore User role in the project, under IAM in Google Cloud Console. Some organizations block that too.

## Changes you might want

- More senders: repeat the search in `syncWatchedSenderToSlate` for each one.
- No due date: set `ADD_DUE_TODAY` to `false`.
- Another list: set `INBOX_LIST_ID` to that list's id. If the list is gone, the tasks show up under "Tasks without a list".
