#!/bin/bash
# Check client branding wizard submissions since last run

SCRIPT_DIR="$(dirname "$0")"
CONFIG_FILE="$SCRIPT_DIR/.deploy-config"
LAST_CHECK_FILE="$SCRIPT_DIR/.submissions-last-check"
CLIENTS_DIR="$SCRIPT_DIR/.ai-workspace/clients"

if [ ! -f "$CONFIG_FILE" ]; then
    echo "Error: .deploy-config not found."
    exit 1
fi
source "$CONFIG_FILE"

SSH_OPTS="-p ${SFTP_PORT:-22}"
if [ -n "$SFTP_KEY_PATH" ]; then
    SSH_OPTS="$SSH_OPTS -i $SFTP_KEY_PATH"
fi

# Get last check timestamp (or epoch if first run)
if [ -f "$LAST_CHECK_FILE" ]; then
    SINCE=$(cat "$LAST_CHECK_FILE")
else
    SINCE="2000-01-01 00:00:00"
fi

NOW=$(date -u '+%Y-%m-%d %H:%M:%S')
echo "Checking for new branding submissions since $SINCE..."
echo ""

FOUND=0

for CLIENT_PATH in "$CLIENTS_DIR"/*/; do
    [ -d "$CLIENT_PATH" ] || continue
    CLIENT_NAME=$(basename "$CLIENT_PATH")
    BRANDING_FILE="$CLIENT_PATH/branding.json"
    [ -f "$BRANDING_FILE" ] || continue

    SUBDOMAIN=$(python3 -c "import json; d=json.load(open('$BRANDING_FILE')); print(d['organization']['subdomain'])")
    REMOTE_DIR="www/$SUBDOMAIN.rankedchoices.com/public_html/branding/submissions"

    # List files newer than last check
    FILES=$(ssh $SSH_OPTS "${SFTP_USER}@${SFTP_HOST}" \
        "find ~/$REMOTE_DIR -name '*.json' -newermt '$SINCE' 2>/dev/null" 2>/dev/null)

    [ -z "$FILES" ] && continue

    for FILE in $FILES; do
        FOUND=$((FOUND + 1))
        BASENAME=$(basename "$FILE")

        echo "=== [$CLIENT_NAME] $BASENAME ==="
        ssh $SSH_OPTS "${SFTP_USER}@${SFTP_HOST}" "cat $FILE" 2>/dev/null | python3 -c "
import sys, json
try:
    d = json.load(sys.stdin)
except:
    print('  (could not parse)')
    sys.exit(0)

org = d.get('organization', {})
colors = d.get('colors', {})
features = d.get('features', {})

print('  Org:      ' + org.get('name', '?'))
print('  Contact:  ' + org.get('contactName', '?') + ' <' + org.get('contactEmail', '?') + '>')
if org.get('customDomain'):
    print('  Domain:   ' + org['customDomain'])
print('  Primary:  ' + colors.get('primary', '?'))
print('  Dark:     ' + colors.get('primary_dark', '?'))
print('  Accent:   ' + colors.get('accent', '?'))
if colors.get('overrides'):
    print('  Overrides: ' + ', '.join(colors['overrides']))
print('  Logo:     ' + ('Yes' if d.get('logo') else 'No'))
print('  Favicon:  ' + ('Yes' if d.get('favicon') else 'No'))

on = [k for k, v in features.items() if v]
off = [k for k, v in features.items() if not v]
if on:  print('  On:       ' + ', '.join(on))
if off: print('  Off:      ' + ', '.join(off))
print('  Submitted: ' + d.get('generatedAt', '?'))
"
        echo ""
    done
done

if [ "$FOUND" -eq 0 ]; then
    echo "No new submissions."
else
    echo "$FOUND new submission(s) found."
fi

# Update timestamp
echo "$NOW" > "$LAST_CHECK_FILE"
