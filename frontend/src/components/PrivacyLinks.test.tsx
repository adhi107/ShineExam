import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import PrivacyLinks from './PrivacyLinks';
import { VICTORY_PRIVACY_URL } from '../platform/android';

afterEach(() => {
  delete window.SHINE_ANDROID;
});

test('the Victory app links to the public deletion section through same-window navigation', () => {
  window.SHINE_ANDROID = { apiBaseUrl: 'https://skillscanjobs.site', privacyPolicyUrl: VICTORY_PRIVACY_URL };
  render(<PrivacyLinks showDisclaimer />);

  expect(screen.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', VICTORY_PRIVACY_URL);
  const deletion = screen.getByRole('link', { name: 'Request account deletion' });
  expect(deletion).toHaveAttribute('href', `${VICTORY_PRIVACY_URL}#account-deletion`);
  expect(deletion).not.toHaveAttribute('target');
  expect(screen.getByRole('link', { name: 'Official exam sources' }))
    .toHaveAttribute('href', `${VICTORY_PRIVACY_URL}#government-affiliation`);
});

test('a separately configured policy link stays available for another portal', () => {
  const privacyPolicyUrl = 'https://policy.shine.test/privacy';
  window.SHINE_ANDROID = { apiBaseUrl: 'https://shine.test', privacyPolicyUrl };
  render(<PrivacyLinks showDisclaimer />);

  expect(screen.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', privacyPolicyUrl);
  expect(screen.queryByRole('link', { name: 'Request account deletion' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Official exam sources' })).toBeNull();
});
