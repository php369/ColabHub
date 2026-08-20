import mongoose from 'mongoose';
import request from 'supertest';
import { connectDatabase } from '../../config/database';
import { createApp } from '../../app';
import { Institute } from '../../models/Institute';
import { invalidateInstituteCache } from '../../services/instituteService';

describe('GET /public/participating-institutes', () => {
  const app = createApp();

  beforeAll(async () => {
    await connectDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  beforeEach(async () => {
    await Institute.deleteMany({});
    invalidateInstituteCache();
  });

  it('returns sorted names of every approved/active tenant', async () => {
    await Institute.create([
      {
        name: 'SRM University-AP',
        shortName: 'SRM-AP',
        status: 'active',
        emailDomains: ['srmap.edu.in'],
        timezone: 'Asia/Kolkata',
        approvedAt: new Date(),
      },
      {
        name: 'Beta College',
        shortName: 'BETA',
        status: 'active',
        emailDomains: ['beta.edu'],
        timezone: 'Asia/Kolkata',
        approvedAt: new Date(),
      },
      {
        name: 'Pending Only',
        shortName: 'PEND',
        status: 'pending',
        emailDomains: ['pending.edu'],
        timezone: 'Asia/Kolkata',
      },
    ]);
    invalidateInstituteCache();

    const res = await request(app).get('/api/v1/public/participating-institutes');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.participatingInstitutes).toEqual(['Beta College', 'SRM University-AP']);
  });
});
