/* Switch Video: site settings.

   searchKey: a YouTube Data API key that every visitor's in-page search can use.
   Leave it empty ("") and each teacher can add their own key in Settings (kept on their device only),
   or Search opens YouTube in a new tab instead.

   A key written here is visible to anyone who looks at the page's code. That is normal for this kind of
   key, but protect it in Google Cloud Console: under "Application restrictions" pick "Websites" and add
   https://excessability.ca/*, and under "API restrictions" allow only "YouTube Data API v3".
   Then other websites cannot use it. Each search uses 100 of the free 10,000 daily units
   (about 100 searches a day for the whole site). */
window.SWITCH_VIDEO_CONFIG = {
  searchKey: ""
};
