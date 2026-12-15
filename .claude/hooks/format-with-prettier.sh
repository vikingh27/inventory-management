#!/bin/bash
# PostToolUse hook: format files Claude edits or writes in client/src with Prettier.
#
# Claude Code passes hook input as JSON on stdin; the edited file's path is at
# .tool_input.file_path. (There is no $CLAUDE_FILE_PATH environment variable.)
# The hook never blocks Claude: every exit path returns 0.

FILE_PATH=$(jq -r '.tool_input.file_path // empty' 2>/dev/null)
[ -z "$FILE_PATH" ] && exit 0

CLIENT_DIR="${CLAUDE_PROJECT_DIR}/client"
PRETTIER="${CLIENT_DIR}/node_modules/.bin/prettier"

# Only format the frontend source: Python, docs and config files are left alone,
# and files inside git worktrees (.claude/worktrees/...) don't match this prefix.
case "$FILE_PATH" in
  "${CLIENT_DIR}/src/"*) ;;
  *) exit 0 ;;
esac

case "$FILE_PATH" in
  *.js|*.vue|*.css|*.json) ;;
  *) exit 0 ;;
esac

# Skip quietly when Prettier isn't installed yet (run `npm install` in client/).
[ -x "$PRETTIER" ] || exit 0

# Run from client/ so Prettier picks up client/.prettierrc.json.
if ! (cd "$CLIENT_DIR" && "$PRETTIER" --write --log-level warn "$FILE_PATH" >/dev/null); then
  # Surface the failure to Claude without blocking the edit.
  echo "Prettier could not format $FILE_PATH (syntax error?)" >&2
fi
exit 0
