import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: 'index.html',
        room: 'room.html',
        building: 'building.html',
        course: 'course.html',
        drills: 'drills.html',
      },
    },
  },
  test: { environment: 'node' },
});
