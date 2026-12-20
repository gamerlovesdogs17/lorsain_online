/**
 * Shared class strings for the profile pages, so the own profile and the
 * public profile render their controls and columns the same way.
 */

/** Secondary action button in the Lorsain system. */
export const PROFILE_BUTTON_CLASS = "lr-btn lr-btn-sm";

/** Quiet Lorsain text link for navigation inside a section. */
export const PROFILE_LINK_CLASS = "lr-link text-sm font-semibold";

/** Page width shared by the header band and the body below it. */
export const PROFILE_CONTAINER_CLASS = "lr-container";

/** Body grid: a main column of about two thirds and an aside. */
export const PROFILE_GRID_CLASS = "grid max-w-full gap-x-8 gap-y-8 lg:grid-cols-3";

/**
 * The main column's width outside the grid, for content that must line up
 * with it: two of three columns plus one gap.
 */
export const PROFILE_MAIN_WIDTH_CLASS = "lg:w-[calc((200%_-_2rem)/3)]";

/** Main column: the primary Lorsain cards. */
export const PROFILE_MAIN_COLUMN_CLASS = "min-w-0 space-y-8 lg:col-span-2";

/** Aside column: secondary sections with smaller headings and body text. */
export const PROFILE_ASIDE_COLUMN_CLASS = "min-w-0 space-y-7";
