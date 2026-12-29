/**
 * VERIFIED SOCIAL PROOF DATA — "Meet Your Tailors" & "Customer Stories"
 * =====================================================================
 * Edit ONLY this file to add real tailors or real customer stories to the Home page.
 * You do NOT need to edit any React component files.
 *
 * IMPORTANT RULES:
 * 1. Keep both arrays empty (`[]`) until you have real, verified people and quotes.
 * 2. When an array is empty, its entire section is automatically hidden on the Home page.
 * 3. Every text field supports English (primary) and optional Bengali (`*Bn`) so the
 *    existing EN / বাংলা language toggle switches smoothly. If a `*Bn` field is omitted,
 *    the primary text is displayed in both languages.
 * 4. Optional fields (`photo`, `quote`, `garmentType`, `rating`) are only rendered when
 *    provided with real values.
 */

export interface TailorProfile {
  /** Unique identifier, e.g. 'tailor-1' */
  id: string;
  /** Real tailor name (English) */
  name: string;
  /** Optional Bengali name */
  nameBn?: string;
  /** Workshop or service area (English), e.g. 'Oxygen Mor, Chattogram' or 'Dhanmondi, Dhaka' */
  area: string;
  /** Optional Bengali area */
  areaBn?: string;
  /** Core tailoring specialty (English), e.g. 'Panjabi & Formal Shirt Cutting' */
  specialty: string;
  /** Optional Bengali specialty */
  specialtyBn?: string;
  /** Verified years of tailoring experience (number, e.g. 12) */
  yearsOfExperience: number;
  /** Real portrait photo URL or local public path (e.g. '/images/tailors/name.jpg') */
  photo?: string;
  /** Optional short real quote from the tailor (English) */
  quote?: string;
  /** Optional Bengali quote */
  quoteBn?: string;
  /** Optional primary garment type (English), e.g. 'Bespoke Panjabi & Suits' */
  garmentType?: string;
  /** Optional Bengali garment type */
  garmentTypeBn?: string;
  /** Optional verified rating out of 5 (e.g. 4.8). Leave undefined if not verified. */
  rating?: number;
}

export interface CustomerStory {
  /** Unique identifier, e.g. 'story-1' */
  id: string;
  /** Real customer name (English) */
  name: string;
  /** Optional Bengali name */
  nameBn?: string;
  /** Customer neighborhood/city (English), e.g. 'Bayazid, Chattogram' or 'Mirpur, Dhaka' */
  area: string;
  /** Optional Bengali area */
  areaBn?: string;
  /** Optional tailoring specialty or service used (English), e.g. 'Own-Fabric Doorstep Pickup' */
  specialty?: string;
  /** Optional Bengali specialty */
  specialtyBn?: string;
  /** Optional years as a customer (leave undefined if not applicable) */
  yearsOfExperience?: number;
  /** Optional real customer or finished garment photo URL/path */
  photo?: string;
  /** Real customer quote (English) */
  quote: string;
  /** Optional Bengali quote */
  quoteBn?: string;
  /** Garment type ordered (English), e.g. 'Custom 3-Piece' or 'Egyptian Cotton Shirt' */
  garmentType: string;
  /** Optional Bengali garment type */
  garmentTypeBn?: string;
  /** Optional verified customer rating out of 5 (e.g. 5). Leave undefined if not verified. */
  rating?: number;
}

/**
 * 1. MEET YOUR TAILORS
 * Leave empty (`[]`) to hide the "Meet Your Tailors" section completely.
 *
 * Example entry (uncomment and replace with real details when ready):
 *
 * {
 *   id: 'tailor-1',
 *   name: 'Real Tailor Name',
 *   nameBn: 'দর্জির আসল নাম',
 *   area: 'Oxygen Mor, Chattogram',
 *   areaBn: 'অক্সিজেন মোড়, চট্টগ্রাম',
 *   specialty: 'Formal Shirts & Panjabi Cutting',
 *   specialtyBn: 'ফরমাল শার্ট ও পাঞ্জাবি কাটিং',
 *   yearsOfExperience: 14,
 *   photo: '/images/tailors/tailor-1.jpg',
 *   quote: 'A good collar and shoulder line make the entire garment sit effortlessly.',
 *   quoteBn: 'নিখুঁত কলার ও শোল্ডার কাটিং পুরো পোশাকের ফিটিং বদলে দেয়।',
 *   garmentType: 'Panjabi, Shirt & Suit',
 *   garmentTypeBn: 'পাঞ্জাবি, শার্ট ও স্যুট',
 * },
 */
export const VERIFIED_TAILORS: TailorProfile[] = [];

/**
 * 2. CUSTOMER STORIES
 * Leave empty (`[]`) to hide the "Customer Stories" section completely.
 *
 * Example entry (uncomment and replace with real verified feedback when ready):
 *
 * {
 *   id: 'story-1',
 *   name: 'Real Customer Name',
 *   nameBn: 'গ্রাহকের আসল নাম',
 *   area: 'Bayazid, Chattogram',
 *   areaBn: 'বায়েজিদ, চট্টগ্রাম',
 *   specialty: 'Doorstep Fabric Pickup',
 *   specialtyBn: 'বাসা থেকে কাপড় সংগ্রহ',
 *   photo: '/images/stories/story-1.jpg',
 *   quote: 'Ordered with my own fabric and tracked every stage without needing to visit the shop.',
 *   quoteBn: 'নিজের কাপড় দিয়ে অর্ডার করেছি এবং দোকানে না গিয়েই প্রতিটি ধাপ ট্র্যাক করতে পেরেছি।',
 *   garmentType: 'Custom Panjabi',
 *   garmentTypeBn: 'কাস্টম পাঞ্জাবি',
 *   rating: 5,
 * },
 */
export const VERIFIED_CUSTOMER_STORIES: CustomerStory[] = [];
