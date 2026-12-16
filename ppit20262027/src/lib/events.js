/*
 * The events of the old hardcoded /events pages. Events are managed in the Events dashboard now
 * (Firestore "eventYears"); this list stays because it is the allowlist for the migrated photo
 * folders events/<year>/<slug>/ in Storage (lib/media/legacy.js) and the source of the one-time import.
 */
export const EVENTS_BY_YEAR = {
  "2526": [
    {
      title: "Welcoming Party",
      slug: "Welcoming-Party",
      description: "BOND BEYOND BORDERS: A fun event to welcome all Indonesian freshmen studying at Shenzhen.",
      downloadLink: "https://drive.google.com/drive/folders/17vhH3g5g6wjRFtGdekW0CLXESMkPf6yT",
    },
    {
      title: "Internal Bonding",
      slug: "Internal-Bonding",
      description: "An event organized by BPH to welcome new members of PPITSZ and strengthen our team spirit.",
      downloadLink: "https://cuhko365-my.sharepoint.com/:f:/g/personal/124040021_link_cuhk_edu_cn/ElPZaBjNKj1Al6tdHAuo238BwQOfrtIq3iRtIUvTqpFU9w?e=BfkEpH",
    },
    {
      title: "Skill-Up",
      slug: "Skill-Up",
      description: "Skill-Up by PKA is an internal growth workshop designed to improve members' soft skills like public speaking, writing and team work.",
      downloadLink: "https://cuhko365-my.sharepoint.com/personal/124040021_link_cuhk_edu_cn/_layouts/15/onedrive.aspx?id=%2Fpersonal%2F124040021%5Flink%5Fcuhk%5Fedu%5Fcn%2FDocuments%2FPPITSZ%2F16%20Nov%2C%20SkillUp&viewid=021c2b47%2D5c4e%2D47ba%2D9a12%2D8b7cda83d54a&ga=1",
    },
    {
      title: "Shenzhen Cup",
      slug: "Shenzhen-Cup",
      description: "Our biggest annual sports event in Shenzhen, encompassing badminton, basketball, mobile legends, and mini soccer.",
      downloadLink: "https://cuhko365-my.sharepoint.com/personal/124040021_link_cuhk_edu_cn/_layouts/15/onedrive.aspx?id=%2Fpersonal%2F124040021%5Flink%5Fcuhk%5Fedu%5Fcn%2FDocuments%2FPPITSZ%2FSZ%20CUP&viewid=021c2b47%2D5c4e%2D47ba%2D9a12%2D8b7cda83d54a&ga=1",
    },
    {
      title: "Riang Ria Nusantara",
      slug: "Riang-Ria-Nusantara",
      description: "2026 New Year's Party! Fun interactive games, performances, photobooth, food, drinks and the most awaited DJ session after party!",
      downloadLink: "https://cuhko365-my.sharepoint.com/:f:/g/personal/124020108_link_cuhk_edu_cn/IgCU9fPTSzGnR5TzA5S5UVajAWDHB8q2lEmcpo4twLqno-E?e=foSteY",
      secondDownloadLink: "https://drive.google.com/drive/folders/1h0-gxM7Qd7mRODguqHgOuST8tP8cVPGM",
      thirdDownloadLink: "https://drive.google.com/drive/folders/1TuFBIrl6-M3fnBSh_EdqTKitkFwhSYV1"
    },
  ],
};
