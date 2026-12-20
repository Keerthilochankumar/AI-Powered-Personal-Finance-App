import 'dotenv/config';
import { seedDemoUser } from './seedData.js';

async function main() {
  console.log('Seeding Nemo demo account (demo-user-001)...');
  await seedDemoUser({ forceReset: true });
  console.log('Seed complete.');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
