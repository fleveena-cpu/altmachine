// Vite raw imports (used by tests to load committed golden fixtures as strings).
// Keeps packages/core free of runtime file/OS access while still reading the
// real file through the bundler.
declare module "*?raw" {
  const content: string;
  export default content;
}
