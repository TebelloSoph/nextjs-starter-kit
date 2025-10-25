// lib/subscription.test.ts
import {
  getSubscriptionDetails,
  isUserSubscribed,
  hasAccessToProduct,
  getUserSubscriptionStatus,
} from './subscription';
import { auth } from '@/lib/auth';
import { db } from '@/db/drizzle';

jest.mock('@/lib/auth', () => ({
  auth: {
    api: {
      getSession: jest.fn(),
    },
  },
}));

jest.mock('@/db/drizzle', () => ({
  db: {
    select: jest.fn().mockReturnThis(),
    from: jest.fn().mockReturnThis(),
    where: jest.fn(),
  },
}));

jest.mock('next/headers', () => ({
  headers: jest.fn(() => new Map()),
}));

describe('getSubscriptionDetails', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should return hasSubscription: false when user is not authenticated', async () => {
    (auth.api.getSession as jest.Mock).mockResolvedValue(null);
    const result = await getSubscriptionDetails();
    expect(result).toEqual({ hasSubscription: false });
  });

  it('should return hasSubscription: false when user has no subscriptions', async () => {
    (auth.api.getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-123' } });
    (db.where as jest.Mock).mockResolvedValue([]);
    const result = await getSubscriptionDetails();
    expect(result).toEqual({ hasSubscription: false });
  });

  it('should return the active subscription details', async () => {
    const activeSub = {
      id: 'sub-active',
      productId: 'prod-1',
      status: 'active',
      amount: 1000,
      currency: 'USD',
      recurringInterval: 'month',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days from now
      cancelAtPeriodEnd: false,
      canceledAt: null,
      createdAt: new Date(),
      userId: 'user-123',
    };
    (auth.api.getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-123' } });
    (db.where as jest.Mock).mockResolvedValue([activeSub]);
    const result = await getSubscriptionDetails();
    expect(result.hasSubscription).toBe(true);
    expect(result.subscription?.id).toBe('sub-active');
    expect(result.error).toBeUndefined();
  });

  it('should return the canceled subscription details with an error', async () => {
    const canceledSub = {
      id: 'sub-canceled',
      productId: 'prod-1',
      status: 'canceled',
      amount: 1000,
      currency: 'USD',
      recurringInterval: 'month',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      cancelAtPeriodEnd: true,
      canceledAt: new Date(),
      createdAt: new Date(),
      userId: 'user-123',
    };
    (auth.api.getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-123' } });
    (db.where as jest.Mock).mockResolvedValue([canceledSub]);
    const result = await getSubscriptionDetails();
    expect(result.hasSubscription).toBe(true);
    expect(result.subscription?.id).toBe('sub-canceled');
    expect(result.error).toBe('Subscription has been canceled');
    expect(result.errorType).toBe('CANCELED');
  });

  it('should return the expired subscription details with an error', async () => {
    const expiredSub = {
      id: 'sub-expired',
      productId: 'prod-1',
      status: 'expired', // Status is not 'active'
      amount: 1000,
      currency: 'USD',
      recurringInterval: 'month',
      currentPeriodStart: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
      currentPeriodEnd: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
      cancelAtPeriodEnd: false,
      canceledAt: null,
      createdAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
      userId: 'user-123',
    };
    (auth.api.getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-123' } });
    // Make sure it returns a subscription that is not active
    (db.where as jest.Mock).mockResolvedValue([expiredSub]);
    const result = await getSubscriptionDetails();
    expect(result.hasSubscription).toBe(true);
    expect(result.subscription?.id).toBe('sub-expired');
    expect(result.error).toBe('Subscription has expired');
    expect(result.errorType).toBe('EXPIRED');
  });

  it('should return a general error when fetching fails', async () => {
    (auth.api.getSession as jest.Mock).mockRejectedValue(new Error('Test error'));
    const result = await getSubscriptionDetails();
    expect(result.hasSubscription).toBe(false);
    expect(result.error).toBe('Failed to load subscription details');
    expect(result.errorType).toBe('GENERAL');
  });
});

describe('isUserSubscribed', () => {
  it('should return true for a user with an active subscription', async () => {
    const activeSub = {
      id: 'sub-active',
      status: 'active',
      productId: 'prod-1',
      // ... other properties
    };
    (auth.api.getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-123' } });
    (db.where as jest.Mock).mockResolvedValue([activeSub]);
    const result = await isUserSubscribed();
    expect(result).toBe(true);
  });

  it('should return false for a user with an inactive subscription', async () => {
    const inactiveSub = {
      id: 'sub-inactive',
      status: 'canceled',
      productId: 'prod-1',
      // ... other properties
    };
    (auth.api.getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-123' } });
    (db.where as jest.Mock).mockResolvedValue([inactiveSub]);
    const result = await isUserSubscribed();
    expect(result).toBe(false);
  });
});

describe('hasAccessToProduct', () => {
  it('should return true for a user with an active subscription to the product', async () => {
    const activeSub = {
      id: 'sub-active',
      status: 'active',
      productId: 'prod-1',
      // ... other properties
    };
    (auth.api.getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-123' } });
    (db.where as jest.Mock).mockResolvedValue([activeSub]);
    const result = await hasAccessToProduct('prod-1');
    expect(result).toBe(true);
  });

  it('should return false for a user with an active subscription to a different product', async () => {
    const activeSub = {
      id: 'sub-active',
      status: 'active',
      productId: 'prod-2',
      // ... other properties
    };
    (auth.api.getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-123' } });
    (db.where as jest.Mock).mockResolvedValue([activeSub]);
    const result = await hasAccessToProduct('prod-1');
    expect(result).toBe(false);
  });
});

describe('getUserSubscriptionStatus', () => {
  it('should return "active" for a user with an active subscription', async () => {
    const activeSub = {
      id: 'sub-active',
      status: 'active',
      productId: 'prod-1',
      // ... other properties
    };
    (auth.api.getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-123' } });
    (db.where as jest.Mock).mockResolvedValue([activeSub]);
    const result = await getUserSubscriptionStatus();
    expect(result).toBe('active');
  });

  it('should return "canceled" for a user with a canceled subscription', async () => {
    const canceledSub = {
      id: 'sub-canceled',
      status: 'canceled',
      productId: 'prod-1',
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      // ... other properties
    };
    (auth.api.getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-123' } });
    (db.where as jest.Mock).mockResolvedValue([canceledSub]);
    const result = await getUserSubscriptionStatus();
    expect(result).toBe('canceled');
  });

  it('should return "expired" for a user with an expired subscription', async () => {
    const expiredSub = {
      id: 'sub-expired',
      status: 'expired',
      productId: 'prod-1',
      currentPeriodEnd: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
      // ... other properties
    };
    (auth.api.getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-123' } });
    (db.where as jest.Mock).mockResolvedValue([expiredSub]);
    const result = await getUserSubscriptionStatus();
    expect(result).toBe('expired');
  });

  it('should return "none" for a user with no subscription', async () => {
    (auth.api.getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-123' } });
    (db.where as jest.Mock).mockResolvedValue([]);
    const result = await getUserSubscriptionStatus();
    expect(result).toBe('none');
  });
});
