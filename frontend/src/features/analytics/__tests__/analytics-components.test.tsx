import { render, screen } from '@testing-library/react';
import { RevenueChart } from '../components/revenue-chart';
import { TopCoursesList } from '../components/top-courses-list';

describe('TopCoursesList', () => {
  it('ranks courses with enrollments and revenue', () => {
    render(<TopCoursesList courses={[{ id: 'a', title: 'Alpha', enrollments: 5, revenueCents: 12000 }, { id: 'b', title: 'Beta', enrollments: 1, revenueCents: 500 }]} />);
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('1');
    expect(items[0]).toHaveTextContent('Alpha');
    expect(items[0]).toHaveTextContent('5 enrolled');
    expect(items[0]).toHaveTextContent('$120.00');
  });
  it('shows an empty message', () => {
    render(<TopCoursesList courses={undefined} />);
    expect(screen.getByText('No data yet.')).toBeInTheDocument();
  });
});

describe('RevenueChart', () => {
  it('has the "last 6 months" heading', () => {
    render(<RevenueChart months={[{ month: 'Jan', revenueCents: 1000 }]} />);
    expect(screen.getByRole('heading', { name: 'Revenue — last 6 months' })).toBeInTheDocument();
  });
});
