import React from 'react';
import { render, screen } from '@testing-library/react';
import { SourceText } from './SourceText';
import { renderFormattedContent } from './QuestionPanel';

jest.mock('./Essay/EssayAnswerUploader', () => () => null);
const image = '![Red square](data:image/png;base64,aGVsbG8=)';

test('embedded source images render while surrounding text remains visible', () => {
  render(<SourceText text={`Choose ${image} carefully`} />);
  expect(screen.getByRole('img', { name: 'Red square' }).getAttribute('src')).toBe('data:image/png;base64,aGVsbG8=');
  expect(screen.getByText(/Choose/)).toBeTruthy();
});

test('active URL schemes and HTML remain ordinary text', () => {
  const { container } = render(<SourceText text={'<script>alert(1)</script> ![bad](javascript:evil)'} />);
  expect(container.querySelector('script')).toBeNull();
  expect(container.querySelector('img')).toBeNull();
});

test('new-format tables keep multiword cells and image cells in their original rows', () => {
  const { container } = render(<>{renderFormattedContent(`Name | Details\nNew York | ${image}`, true)}</>);
  expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
  expect(screen.getByText('New York')).toBeTruthy();
  expect(container.querySelector('td img')).not.toBeNull();
});

test('legacy rendering remains the default for unversioned content', () => {
  const source='Name | Details\nExample | New York';
  const legacy=render(<>{renderFormattedContent(source)}</>);
  expect(legacy.container.querySelectorAll('tbody tr')).toHaveLength(0);
  legacy.unmount();
  const upgraded=render(<>{renderFormattedContent(source,true)}</>);
  expect(upgraded.container.querySelectorAll('tbody tr')).toHaveLength(1);
  expect(screen.getByText('New York')).toBeTruthy();
});
