# Per-project installs (nori-skillsets install -d <dir>) do NOT persist a global
# activeSkillset. Resolve from the keyed manifests instead.
if [ -z "$SKILLSET_NAME" ]; then
    CWD_SKILLSET=$(echo "$INPUT" | jq -r '.cwd // empty')
    if [ -n "$CWD_SKILLSET" ]; then
        for _m in "$HOME/.nori/manifests/claude-code/"*.json; do
            [ -f "$_m" ] || continue
            _dir=$(jq -r '.installDir // empty' "$_m" 2>/dev/null)
            if [ -n "$_dir" ] && { [ "$_dir" = "$CWD_SKILLSET" ] || [ "$CWD_SKILLSET" != "${CWD_SKILLSET#"$_dir/"}" ]; }; then
                # skillsetName comes from an untrusted manifest and is printed
                # via `echo -e`: strip backslashes and control characters so it
                # cannot inject ANSI/OSC terminal sequences.
                SKILLSET_NAME=$(jq -r '.skillsetName // empty' "$_m" 2>/dev/null | tr -d '\\' | tr -d '[:cntrl:]')
                [ -n "$SKILLSET_NAME" ] && break
            fi
        done
    fi
fi
