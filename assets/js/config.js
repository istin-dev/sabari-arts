/* =========================================================
   SABARI ARTS — connection settings
   Paste the two values from: Supabase → Project Settings → API
   (The "anon public" key is SAFE to expose — all security is
   enforced by the database rules in supabase/schema.sql.
   NEVER put the "service_role" key here.)
   ========================================================= */
window.SABARI_CONFIG = {
  SUPABASE_URL: "",       // e.g. "https://abcdxyz.supabase.co"
  SUPABASE_ANON_KEY: "",  // e.g. "eyJhbGciOi..."
};

/* Default content — shown until the owner edits it in the admin panel. */
window.SABARI_DEFAULTS = {
  settings: {
    business_name: "Sabari Arts",
    tagline: "Frames & Flex",
    hero_title: "Your Celebrations, Designed to Shine",
    hero_subtitle: "Birthday posters, wedding flex banners, photo frames & invitations — custom-designed with love, printed with care.",
    phone: "9360994759",
    whatsapp: "919360994759",
    email: "",
    address: "Tamil Nadu, India",
    hours: "Mon – Sun · 9:00 AM – 9:00 PM",
    map_url: "",
    instagram: "",
    facebook: "",
    youtube: "",
    about_title: "Designs that make every moment unforgettable",
    about_text: "Sabari Arts creates eye-catching flex banners, birthday posters, wedding designs, photo frames and invitation cards. Every design is made to order — share your photos and ideas, and we turn them into something your family and friends will remember.",
    stat_designs: "1000+",
    stat_customers: "500+",
    stat_years: "5+",
    announcement: "",
    show_testimonials: true,
    accent: "#d4a537"
  },
  categories: [
    { name: "Birthday", slug: "birthday" },
    { name: "Wedding", slug: "wedding" },
    { name: "Flex Banners", slug: "flex" },
    { name: "Invitations", slug: "invitation" },
    { name: "Custom Frames", slug: "custom" }
  ],
  works: [
    { title: "Sidharth — 1st Birthday", category: "birthday", image_url: "assets/img/works/work-1.webp", featured: true },
    { title: "Ajith weds Swathi", category: "wedding", image_url: "assets/img/works/work-2.webp", featured: true },
    { title: "Karthikeyan weds Archana — Friends Flex", category: "flex", image_url: "assets/img/works/work-3.webp" },
    { title: "Thejasri — First Birthday", category: "birthday", image_url: "assets/img/works/work-4.webp", featured: true },
    { title: "Wedding Wishes — Friends Banner", category: "flex", image_url: "assets/img/works/work-5.webp" },
    { title: "Dinakaran & Lavanya", category: "wedding", image_url: "assets/img/works/work-6.webp" },
    { title: "Our Love Story — Timeline Frame", category: "custom", image_url: "assets/img/works/work-7.webp", featured: true },
    { title: "Birthday Flex — Family & Friends", category: "flex", image_url: "assets/img/works/work-8.webp" },
    { title: "Thirumana Vazhthu", category: "wedding", image_url: "assets/img/works/work-9.webp" },
    { title: "Keerthana — Birthday Calendar Collage", category: "custom", image_url: "assets/img/works/work-10.webp" },
    { title: "Our Little Princess — Diamond Cutout", category: "birthday", image_url: "assets/img/works/work-11.webp" },
    { title: "Namma Veettu Kalyanam", category: "wedding", image_url: "assets/img/works/work-12.webp" },
    { title: "Anandharaj weds Jayapriya", category: "wedding", image_url: "assets/img/works/work-13.webp", featured: true },
    { title: "Marriage Welcome Standee", category: "flex", image_url: "assets/img/works/work-14.webp" },
    { title: "Kaadhal to Kalyanam — Invitation", category: "invitation", image_url: "assets/img/works/work-15.webp", featured: true }
  ],
  services: [
    { title: "Flex Banners", icon: "🎉", description: "Big, bright flex banners for weddings, birthdays, temple festivals and shop openings — printed in any size." },
    { title: "Birthday Posters", icon: "🎂", description: "First birthday, kids and friends birthday posters with custom names, photos and themes." },
    { title: "Wedding Designs", icon: "💍", description: "Wedding wishes, welcome boards, cutouts and standees with Tamil & English lettering." },
    { title: "Photo Frames", icon: "🖼️", description: "Premium photo frames, collage frames and love-story timeline frames for gifting." },
    { title: "Invitation Cards", icon: "💌", description: "Creative wedding & function invitations — traditional, modern or fun." },
    { title: "Logo & Branding", icon: "✨", description: "Logos, visiting cards and social media posters for your business." }
  ],
  testimonials: []
};
