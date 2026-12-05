import { fireEvent, render, screen } from '@testing-library/react';
import { CourseCard } from '../components/course-card';

let mockSaved = false;
const mockToggle = jest.fn();
jest.mock('@/features/wishlist', () => ({ useWishlist: () => ({ inWishlist: () => mockSaved, toggleWishlist: mockToggle }) }));

const course = { id: 'c1', slug: 'react-101', title: 'React 101', category: 'programming', level: 'BEGINNER', priceCents: 4999, creatorName: 'Jane Creator', averageRating: 4.5, reviewCount: 1200 };
beforeEach(() => { mockSaved = false; });

describe('CourseCard', () => {
  it('shows title, instructor, formatted price, level and rating', () => {
    render(<CourseCard course={course} />);
    expect(screen.getByText('React 101')).toBeInTheDocument();
    expect(screen.getByText('Jane Creator')).toBeInTheDocument();
    expect(screen.getByText('$49.99')).toBeInTheDocument();
    expect(screen.getByText('Beginner')).toBeInTheDocument();
    expect(screen.getByText('4.5')).toBeInTheDocument();
  });
  it('links to the course page', () => {
    render(<CourseCard course={course} />);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/courses/react-101');
  });
  it('says "Free" for a zero price and badges 10+ enrollments as Bestseller', () => {
    render(<CourseCard course={{ ...course, priceCents: 0, enrollmentCount: 25 }} />);
    expect(screen.getByText('Free')).toBeInTheDocument();
    expect(screen.getByText('Bestseller')).toBeInTheDocument();
  });
  it('toggles the wishlist', () => {
    render(<CourseCard course={course} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to wishlist' }));
    expect(mockToggle).toHaveBeenCalledWith('c1');
  });
  it('reflects a saved course in the button state (so it can be REMOVED from the card)', () => {
    mockSaved = true;
    render(<CourseCard course={course} />);
    expect(screen.getByRole('button', { name: 'Remove from wishlist' })).toHaveAttribute('aria-pressed', 'true');
  });
});
