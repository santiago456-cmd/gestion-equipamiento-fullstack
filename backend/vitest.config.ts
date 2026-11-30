import { defineConfig } from 'vitest/config'

export default defineConfig({
    test: {
        setupFiles: ['./tests/setup.ts'],
        globals: true,
        environment: 'node',
        testTimeout: 15000,
        hookTimeout: 15000,
        fileParallelism: false,
        coverage: {
            provider: "v8",
            include: ["src/**/*.ts"],
            exclude: ["src/**/*.d.ts", "src/types/**"],
            reporter: ["text", "html", "lcov", "json"],
            reportsDirectory: "./coverage",
            clean: true,
            thresholds: {
                statements: 85,
                branches: 80,
                functions: 85,
                lines: 85,
            },
        },
    }
})