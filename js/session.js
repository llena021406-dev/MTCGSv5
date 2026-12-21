'use strict';

// Session
let SESSION = { user: null };
const currentUser = () => SESSION.user;

// Role configs
// Five roles only. Finance covers the former cashier, accountant and auditor work.
const ROLE_LABELS = {
  finance: 'Finance / Cashier',
  teacher: 'Teacher',
  parent: 'Parent / Guardian',
  registrar: 'Registrar',
  branch: 'Branch Head',
};
// accounts saved under a role that was retired are moved to the role that now does that work
const LEGACY_ROLE = {
  cashier: 'finance',
  accountant: 'finance',
  auditor: 'finance',
  admin: 'registrar',
  lis: 'registrar',
  president: 'branch',
};
const ROLE_NAV = {
  parent: [
    {
      s: 'My Students',
      items: [
        { id: 'dashboard', l: 'Balances & Payments', i: 'grid' },
        { id: 'profile', l: 'Account & Password', i: 'user-check' },
      ],
    },
  ],
  finance: [
    {
      s: 'Overview',
      items: [
        { id: 'dashboard', l: 'Dashboard', i: 'grid' },
        { id: 'collections', l: 'Collections', i: 'dollar', b: '3' },
        { id: 'receivables', l: 'Receivables', i: 'file-text' },
        { id: 'receipts', l: 'Official Receipts', i: 'clipboard' },
      ],
    },
    {
      s: 'Students',
      items: [
        { id: 'soa', l: 'Statement of Accounts', i: 'list' },
        { id: 'vouchers', l: 'Vouchers & Grants', i: 'tag' },
        { id: 'discounts', l: 'Discounts', i: 'smile' },
      ],
    },
    {
      s: 'Reports',
      items: [
        { id: 'daily-cash', l: 'Daily Cash Report', i: 'briefcase' },
        { id: 'aging', l: 'Aging Receivables', i: 'activity' },
        { id: 'audit', l: 'Audit Trail', i: 'shield' },
      ],
    },
  ],
  registrar: [
    {
      s: 'Enrollment',
      items: [
        { id: 'dashboard', l: 'Dashboard', i: 'grid' },
        { id: 'enroll', l: 'Enrollment', i: 'user-plus', b: 'NEW' },
        { id: 'students', l: 'Student Records', i: 'users' },
        { id: 'requirements', l: 'Requirements', i: 'check-circle' },
      ],
    },
    {
      s: 'Records',
      items: [
        { id: 'sections', l: 'Sections', i: 'list' },
        { id: 'timetable', l: 'Class Timetables', i: 'calendar' },
        { id: 'lis', l: 'LIS / EBEIS Export', i: 'download' },
        { id: 'soa', l: 'Statement of Accounts', i: 'list' },
        { id: 'vouchers', l: 'Vouchers & Grants', i: 'tag' },
      ],
    },
    {
      s: 'Reports',
      items: [
        { id: 'sf-reports', l: 'SF1–SF10 Reports', i: 'file-text' },
        { id: 'audit', l: 'Audit Trail', i: 'shield' },
      ],
    },
  ],
  branch: [
    {
      s: 'Overview',
      items: [
        { id: 'dashboard', l: 'Dashboard', i: 'grid' },
        { id: 'students', l: 'Student Records', i: 'users' },
        { id: 'timetable', l: 'AI Timetable', i: 'calendar', b: 'AI' },
        { id: 'collections', l: 'Collections', i: 'dollar' },
        { id: 'receivables', l: 'Receivables', i: 'file-text' },
        { id: 'multi-branch', l: 'Multi-Branch View', i: 'map' },
      ],
    },
    {
      s: 'Management',
      items: [
        { id: 'enroll', l: 'Enrollment', i: 'user-plus' },
        { id: 'teachers', l: 'Teachers', i: 'user-check' },
        { id: 'sections', l: 'Sections', i: 'list' },
        { id: 'soa', l: 'Statement of Accounts', i: 'list' },
        { id: 'vouchers', l: 'Vouchers & Grants', i: 'tag' },
        { id: 'discounts', l: 'Discounts', i: 'smile' },
      ],
    },
    {
      s: 'Reports',
      items: [
        { id: 'daily-cash', l: 'Daily Cash Report', i: 'briefcase' },
        { id: 'sf-reports', l: 'SF Reports', i: 'file-text' },
        { id: 'audit', l: 'Audit Trail', i: 'shield' },
      ],
    },
    { s: 'Admin', items: [{ id: 'user-mgmt', l: 'User Management', i: 'user-check' }] },
  ],
  teacher: [
    {
      s: 'My Classes',
      items: [
        { id: 'dashboard', l: 'Dashboard', i: 'grid' },
        { id: 'timetable', l: 'My Timetable', i: 'calendar' },
        { id: 'students', l: 'My Students', i: 'users' },
      ],
    },
    {
      s: 'Records',
      items: [
        { id: 'sf-reports', l: 'Class Records', i: 'file-text' },
        { id: 'audit', l: 'Activity Log', i: 'shield' },
      ],
    },
  ],
};
