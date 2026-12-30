set -eu
cd "$Z"
NT105_TEST_STORAGE=1 NT_SQLITE_44=1 NT104_FIXTURE=local-synthetic NT_PRIVATE_VISUAL=1 node checks/run.cjs "${1:-$Z/stage/assets}" "$Z/server111.cjs"
