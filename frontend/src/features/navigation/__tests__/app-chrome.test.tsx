import { render, screen } from '@testing-library/react';
import { AppChrome } from '../components/app-chrome';

let mockPath = '/';
jest.mock('next/navigation', () => ({ usePathname: () => mockPath }));
jest.mock('../components/site-header', () => ({ SiteHeader: () => require('react').createElement('header', { 'data-testid': 'header' }) }));
jest.mock('../components/site-footer', () => ({ SiteFooter: () => require('react').createElement('footer', { 'data-testid': 'footer' }) }));

describe('AppChrome — regression: the header must appear on dashboards too', () => {
  it.each(['/dashboard', '/admin', '/superadmin', '/creator/dashboard', '/creator/courses/new', '/my-courses', '/profile'])('%s shows the header but not the footer', (path) => {
    mockPath = path;
    render(<AppChrome><p>content</p></AppChrome>);
    expect(screen.getByTestId('header')).toBeInTheDocument();
    expect(screen.queryByTestId('footer')).not.toBeInTheDocument();
    expect(screen.getByText('content')).toBeInTheDocument();
  });
  it.each(['/', '/courses', '/login', '/preview/c1', '/learn/e1'])('%s shows header and footer', (path) => {
    mockPath = path;
    render(<AppChrome><p>content</p></AppChrome>);
    expect(screen.getByTestId('header')).toBeInTheDocument();
    expect(screen.getByTestId('footer')).toBeInTheDocument();
  });
});
