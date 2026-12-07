// G3 review table (core/lib3d.ts): per library entry, the corrected depth per bone (d: bone id -> front-drawn: forward reach, side-drawn:
// sideways reach, see lib3d.ts) and checked = reviewed with the owner (✓ in the library). Keys: "p:<pose id>",
// "a:<animation id>" (checked flag for the whole motion), "a:<animation id>@<key index>" (one key's d). Filled in the G3b review pass,
// category by category (Standing first).
export const LIB3D_FIXES: Record<string, { d?: Record<string, number>; checked?: boolean }> = {};
