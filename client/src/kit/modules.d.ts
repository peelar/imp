// The modules the client's build makes itself (scripts/build.ts), and the files esbuild loads as they are.

declare module "imp:icons" {
  /** Every icon in public/assets/icons by its file's name: its viewBox and its one path. */
  const icons: Readonly<
    Record<string, { readonly viewBox: string; readonly d: string } | undefined>
  >;

  export default icons;
}

declare module "*.css";
