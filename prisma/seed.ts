/**
 * Demo data for RepairHub.
 *   npm run seed
 *
 * Every account below uses the password: Pass123!
 */
import { PrismaClient, Prisma, RequestStatus, UrgencyLevel, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const PASSWORD = 'Pass123!';

const PHOTO = (id: string, w = 800) => `https://images.unsplash.com/photo-${id}?w=${w}&q=80`;

const CATEGORIES = [
  { name: 'Plumbing', icon: 'droplet', description: 'Leaks, pipes, taps, water heaters and drainage.', photo: '1607472586893-edb57bdc0e39' },
  { name: 'Electrical', icon: 'zap', description: 'Wiring, switchboards, lighting and fault finding.', photo: '1621905251189-08b45d6a269e' },
  { name: 'Cleaning', icon: 'sparkles', description: 'Deep cleaning, post-renovation and regular housekeeping.', photo: '1581578731548-c64695cc6952' },
  { name: 'AC Repair', icon: 'wind', description: 'Air conditioner servicing, gas refill and installation.', photo: '1621905252507-b35492cc74b4' },
  { name: 'Carpentry', icon: 'hammer', description: 'Furniture repair, fittings, doors and custom woodwork.', photo: '1504148455328-c376907d081c' },
  { name: 'Painting', icon: 'paintbrush', description: 'Interior and exterior painting and surface preparation.', photo: '1562259949-e8e7689d7828' },
];

/**
 * Real portrait photos for the demo accounts, so the seeded site looks like a
 * live marketplace rather than a wall of initials. Each URL is fixed, so
 * re-seeding always produces the same faces.
 *
 * The frontend falls back to a generated initials avatar if any of these fail
 * to load, and new signups start with no photo until they set one.
 */
const portrait = (gender: 'men' | 'women', n: number) =>
  `https://randomuser.me/api/portraits/${gender}/${n}.jpg`;

/** Generated initials avatar — used for accounts with no real photo. */
const initials = (name: string) =>
  `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name)}&backgroundType=gradientLinear&fontWeight=600`;

const slugify = (value: string): string =>
  value.toLowerCase().trim().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-');

async function main() {
  console.log('🌱  Seeding RepairHub…');

  // Clean slate — order matters because of foreign keys.
  await prisma.review.deleteMany();
  await prisma.bookingRequest.deleteMany();
  await prisma.service.deleteMany();
  await prisma.serviceCategory.deleteMany();
  await prisma.providerProfile.deleteMany();
  await prisma.user.deleteMany();

  const hashed = await bcrypt.hash(PASSWORD, 12);

  // ── Admin ────────────────────────────────────────────────
  const admin = await prisma.user.create({
    data: {
      name: 'Site Admin',
      email: 'admin@repairhub.com',
      password: hashed,
      phone: '+8801700000000',
      address: 'Gulshan 1, Dhaka',
      avatarUrl: initials('Site Admin'),
      role: UserRole.ADMIN,
    },
  });

  // ── Categories ───────────────────────────────────────────
  const categories = await Promise.all(
    CATEGORIES.map((c) =>
      prisma.serviceCategory.create({
        data: {
          name: c.name,
          slug: slugify(c.name),
          description: c.description,
          icon: c.icon,
          imageUrl: PHOTO(c.photo, 1200),
        },
      }),
    ),
  );
  const categoryBySlug = Object.fromEntries(categories.map((c) => [c.slug, c]));

  // ── Providers ────────────────────────────────────────────
  const providerSeeds = [
    { name: 'Rahim Uddin', email: 'rahim@repairhub.com', photo: portrait('men', 32), bio: 'Licensed plumber with a decade of residential experience.', years: 10, rate: 850, area: 'Dhanmondi, Dhaka', verified: true },
    { name: 'Karim Hossain', email: 'karim@repairhub.com', photo: portrait('men', 75), bio: 'Certified electrician specialising in fault diagnosis and rewiring.', years: 7, rate: 900, area: 'Uttara, Dhaka', verified: true },
    { name: 'Nusrat Jahan', email: 'nusrat@repairhub.com', photo: portrait('women', 44), bio: 'Runs a small deep-cleaning crew for homes and offices.', years: 5, rate: 600, area: 'Banani, Dhaka', verified: true },
    { name: 'Shakib Al Amin', email: 'shakib@repairhub.com', photo: portrait('men', 11), bio: 'AC servicing and installation for split and window units.', years: 8, rate: 1000, area: 'Mirpur, Dhaka', verified: false },
  ];

  const providers = [];
  for (const p of providerSeeds) {
    const user = await prisma.user.create({
      data: {
        name: p.name,
        email: p.email,
        password: hashed,
        phone: '+88017' + Math.floor(10000000 + Math.random() * 89999999),
        address: p.area,
        avatarUrl: p.photo,
        role: UserRole.PROVIDER,
        providerProfile: {
          create: {
            bio: p.bio,
            experienceYears: p.years,
            hourlyRate: new Prisma.Decimal(p.rate),
            serviceArea: p.area,
            isVerified: p.verified,
          },
        },
      },
      include: { providerProfile: true },
    });
    providers.push(user);
  }

  // ── Customers ────────────────────────────────────────────
  const customerSeeds = [
    { name: 'Ayesha Siddiqua', email: 'ayesha@example.com', photo: portrait('women', 68), address: 'House 12, Road 5, Dhanmondi, Dhaka' },
    { name: 'Tanvir Ahmed', email: 'tanvir@example.com', photo: portrait('men', 54), address: 'Flat 4B, Sector 7, Uttara, Dhaka' },
    { name: 'Farhana Islam', email: 'farhana@example.com', photo: portrait('women', 26), address: 'Road 11, Banani, Dhaka' },
  ];

  const customers = await Promise.all(
    customerSeeds.map((c) =>
      prisma.user.create({
        data: {
          name: c.name,
          email: c.email,
          password: hashed,
          phone: '+88018' + Math.floor(10000000 + Math.random() * 89999999),
          address: c.address,
          avatarUrl: c.photo,
          role: UserRole.CUSTOMER,
        },
      }),
    ),
  );

  // ── Services ─────────────────────────────────────────────
  const serviceSeeds = [
    { p: 0, cat: 'plumbing', title: 'Emergency Leak & Pipe Repair', price: 1200, mins: 90, photo: '1607472586893-edb57bdc0e39', desc: 'Same-day repair for burst pipes, dripping taps and leaking joints. Our plumber arrives with the common fittings already on the van, so most jobs are finished in a single visit. Parts beyond the standard kit are billed at cost.' },
    { p: 0, cat: 'plumbing', title: 'Bathroom Fitting Installation', price: 2500, mins: 180, photo: '1552321554-5fefe8c9ef14', desc: 'Installation of basins, commodes, showers and mixer taps with full sealing and pressure testing. Includes removal and disposal of the old fitting.' },
    { p: 0, cat: 'plumbing', title: 'Water Heater Service & Repair', price: 1800, mins: 120, photo: '1585704032915-c3400ca199e7', desc: 'Descaling, thermostat check, element replacement and safety-valve testing for electric and gas geysers.' },
    { p: 1, cat: 'electrical', title: 'Home Wiring Fault Diagnosis', price: 1500, mins: 120, photo: '1621905251189-08b45d6a269e', desc: 'Full circuit inspection to trace short circuits, tripping breakers and dead sockets. You get a written summary of what was found and what it will cost to fix.' },
    { p: 1, cat: 'electrical', title: 'Light & Fan Installation', price: 800, mins: 60, photo: '1565374392334-1a5d0ba1d4a2', desc: 'Mounting and wiring of ceiling fans, chandeliers, LED panels and wall lights, including switch and regulator wiring.' },
    { p: 1, cat: 'electrical', title: 'Switchboard Upgrade & Safety Check', price: 3200, mins: 240, photo: '1558618666-fcd25c85cd64', desc: 'Replacement of an ageing distribution board with a modern RCD-protected unit, plus an earthing and load-balance check across the property.' },
    { p: 2, cat: 'cleaning', title: 'Deep Home Cleaning (2–3 Bedrooms)', price: 3500, mins: 300, photo: '1581578731548-c64695cc6952', desc: 'Full apartment deep clean covering kitchen, bathrooms, floors, windows, balconies and inside cupboards. A two-person crew, all materials included.' },
    { p: 2, cat: 'cleaning', title: 'Post-Renovation Cleanup', price: 4500, mins: 360, photo: '1527515637462-cff94eecc1ac', desc: 'Removal of construction dust, cement splashes, paint marks and debris after renovation work, finishing with a full polish of floors and glass.' },
    { p: 2, cat: 'cleaning', title: 'Sofa & Carpet Shampooing', price: 2000, mins: 150, photo: '1616486338812-3dadae4b4ace', desc: 'Hot-water extraction cleaning for upholstery and rugs, lifting stains and odours without soaking the fabric.' },
    { p: 3, cat: 'ac-repair', title: 'Split AC Servicing & Gas Refill', price: 2200, mins: 120, photo: '1621905252507-b35492cc74b4', desc: 'Coil cleaning, filter wash, drain flush, gas pressure check and refill for split air conditioners. Cooling performance is measured before and after.' },
    { p: 3, cat: 'ac-repair', title: 'New AC Installation', price: 3000, mins: 180, photo: '1631545806609-24b0dd7ab6f8', desc: 'Wall mounting, copper piping, drainage setup, electrical connection and first-run testing for a new split unit.' },
    { p: 0, cat: 'carpentry', title: 'Furniture Repair & Assembly', price: 1400, mins: 120, photo: '1504148455328-c376907d081c', desc: 'Repair of loose joints, broken drawers, sagging doors and hinges, plus flat-pack assembly for new furniture.' },
    { p: 1, cat: 'painting', title: 'Interior Room Painting', price: 5500, mins: 480, photo: '1562259949-e8e7689d7828', desc: 'Surface preparation, filling, priming and two coats of emulsion for a standard room. Furniture is covered and the room is cleaned afterwards.' },
  ];

  const services = [];
  for (const s of serviceSeeds) {
    const created = await prisma.service.create({
      data: {
        title: s.title,
        description: s.desc,
        basePrice: new Prisma.Decimal(s.price),
        durationMinutes: s.mins,
        imageUrl: PHOTO(s.photo, 1000),
        categoryId: categoryBySlug[s.cat].id,
        providerId: providers[s.p].providerProfile!.id,
      },
    });
    services.push(created);
  }

  // ── Bookings ─────────────────────────────────────────────
  const day = (offset: number, hour: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    d.setHours(hour, 0, 0, 0);
    return d;
  };

  const bookingSeeds = [
    { c: 0, s: 0, when: day(-14, 10), status: RequestStatus.COMPLETED, urgency: UrgencyLevel.EMERGENCY },
    { c: 0, s: 6, when: day(-7, 9), status: RequestStatus.COMPLETED, urgency: UrgencyLevel.NORMAL },
    { c: 1, s: 3, when: day(-5, 14), status: RequestStatus.COMPLETED, urgency: UrgencyLevel.HIGH },
    { c: 1, s: 9, when: day(-11, 15), status: RequestStatus.COMPLETED, urgency: UrgencyLevel.NORMAL },
    { c: 2, s: 1, when: day(-3, 11), status: RequestStatus.COMPLETED, urgency: UrgencyLevel.NORMAL },
    { c: 2, s: 7, when: day(-9, 8), status: RequestStatus.COMPLETED, urgency: UrgencyLevel.HIGH },
    { c: 0, s: 4, when: day(-2, 17), status: RequestStatus.COMPLETED, urgency: UrgencyLevel.LOW },
    { c: 1, s: 9, when: day(2, 11), status: RequestStatus.ACCEPTED, urgency: UrgencyLevel.NORMAL },
    { c: 2, s: 4, when: day(3, 16), status: RequestStatus.PENDING, urgency: UrgencyLevel.LOW },
    { c: 2, s: 8, when: day(5, 8), status: RequestStatus.PENDING, urgency: UrgencyLevel.NORMAL },
    { c: 0, s: 10, when: day(1, 13), status: RequestStatus.IN_PROGRESS, urgency: UrgencyLevel.HIGH },
    { c: 1, s: 12, when: day(6, 9), status: RequestStatus.ACCEPTED, urgency: UrgencyLevel.NORMAL },
    { c: 0, s: 2, when: day(-20, 10), status: RequestStatus.CANCELLED, urgency: UrgencyLevel.NORMAL },
  ];

  const bookings = [];
  for (const b of bookingSeeds) {
    const service = services[b.s];
    const created = await prisma.bookingRequest.create({
      data: {
        customerId: customers[b.c].id,
        serviceId: service.id,
        providerId: service.providerId,
        scheduledAt: b.when,
        address: customers[b.c].address ?? 'Dhaka',
        notes: 'Please call 15 minutes before arriving.',
        urgency: b.urgency,
        status: b.status,
        totalPrice: service.basePrice,
        completedAt: b.status === RequestStatus.COMPLETED ? b.when : null,
      },
    });
    bookings.push(created);
  }

  // ── Reviews (only on completed bookings) ─────────────────
  const reviewSeeds = [
    { b: 0, rating: 5, comment: 'Arrived within the hour and fixed the burst pipe properly. Explained what had failed and why, and cleaned up after himself. Very professional.' },
    { b: 1, rating: 4, comment: 'The flat looks spotless — they even got the grout in the bathroom back to white. Took a little longer than quoted but it was worth it.' },
    { b: 2, rating: 5, comment: 'Found the fault in twenty minutes after two other electricians gave up on it. Fair price for the work.' },
    { b: 3, rating: 5, comment: 'AC is cooling like new again. Turned up on time and showed me the pressure readings before and after.' },
    { b: 4, rating: 4, comment: 'Good work on the bathroom fittings. One small leak on the first day but he came back the next morning and sorted it.' },
    { b: 5, rating: 5, comment: 'Booked the post-renovation clean and honestly did not expect this much. Not a speck of cement dust left anywhere.' },
    { b: 6, rating: 4, comment: 'Fans and lights all installed neatly, wiring tucked away properly. Would use again.' },
  ];

  for (const r of reviewSeeds) {
    const booking = bookings[r.b];
    await prisma.review.create({
      data: {
        bookingId: booking.id,
        customerId: booking.customerId,
        providerId: booking.providerId,
        serviceId: booking.serviceId,
        rating: r.rating,
        comment: r.comment,
      },
    });
  }

  // Roll up ratings and job counts so the seeded data is self-consistent.
  for (const provider of providers) {
    const profileId = provider.providerProfile!.id;
    const [agg, completed] = await Promise.all([
      prisma.review.aggregate({ where: { providerId: profileId, isDeleted: false }, _avg: { rating: true } }),
      prisma.bookingRequest.count({ where: { providerId: profileId, status: RequestStatus.COMPLETED } }),
    ]);
    await prisma.providerProfile.update({
      where: { id: profileId },
      data: {
        avgRating: new Prisma.Decimal(agg._avg.rating ?? 0),
        totalJobs: completed,
      },
    });
  }

  console.log(`
✅  Seed complete
    Categories : ${categories.length}
    Providers  : ${providers.length}
    Customers  : ${customers.length}
    Services   : ${services.length}
    Bookings   : ${bookings.length}
    Reviews    : ${reviewSeeds.length}

    Login with password "${PASSWORD}"
      admin    → ${admin.email}
      provider → rahim@repairhub.com
      customer → ayesha@example.com
`);
}

main()
  .catch((error) => {
    console.error('❌  Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
