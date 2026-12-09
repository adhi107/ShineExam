import React from 'react';
import { privacyPolicyUrl, VICTORY_PRIVACY_URL } from '../platform/android';
import './PrivacyLinks.css';

export default function PrivacyLinks({ showDisclaimer = false }: { showDisclaimer?: boolean }) {
  const policy = privacyPolicyUrl();
  if (!policy) return null;

  const policyUrl = new URL(policy);
  policyUrl.hash = '';
  policyUrl.search = '';
  const isVictoryPolicy = policyUrl.href === VICTORY_PRIVACY_URL;

  return (
    <>
      <nav className="privacy-links" aria-label="Privacy and account deletion">
        <a href={policy} rel="noreferrer">Privacy policy</a>
        {isVictoryPolicy && (
          <a href={new URL('#account-deletion', policy).href} rel="noreferrer">Request account deletion</a>
        )}
      </nav>
      {showDisclaimer && isVictoryPolicy && (
        <p className="privacy-disclaimer">
          Victory Study Circle Vizag is an independent exam preparation platform with no government
          affiliation or endorsement.{' '}
          <a href={new URL('#government-affiliation', policy).href} rel="noreferrer">Official exam sources</a>
        </p>
      )}
    </>
  );
}
