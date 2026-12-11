# Shared local build counter. Call with project_dir and release_build set.
build_number_managed=false
build_pid_lock=''

start_build_number() {
    local state_dir="$project_dir/.sbx-build"
    local previous_number=0
    mkdir -p "$state_dir"

    if [[ $(uname -s) == Darwin ]]; then
        local lock="$state_dir/lock.macos"
        if ! shlock -f "$lock" -p "$$"; then
            printf 'Build-Zähler konnte nicht gesperrt werden: %s\n' "$lock" >&2
            return 1
        fi
        build_pid_lock=$lock
    else
        exec 9>"$state_dir/lock"
        flock 9
    fi

    counter_file="$state_dir/number"
    next_number=0
    export VITE_BUILD_NUMBER=''
    if ! $release_build; then
        if [[ -e $counter_file ]]; then
            previous_number=$(<"$counter_file")
        fi
        if [[ ! $previous_number =~ ^(0|[1-9][0-9]{0,14})$ ]]; then
            printf 'Ungültige Buildnummer in %s\n' "$counter_file" >&2
            return 1
        fi
        next_number=$((previous_number+1))
        export VITE_BUILD_NUMBER="$next_number"
    fi
    build_number_managed=true
}

save_build_number() {
    if $build_number_managed; then
        local update
        update=$(mktemp "$counter_file.XXXXXX")
        printf '%s\n' "$next_number" > "$update"
        mv -f "$update" "$counter_file"
    fi
}

finish_build_number() {
    if [[ -n $build_pid_lock ]]; then
        unlink "$build_pid_lock"
    fi
}
