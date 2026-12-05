import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useHeaderMenu } from '../hooks/use-header-menu';

describe('useHeaderMenu', () => {
  it('opens one menu at a time and toggles it closed', () => {
    const { result } = renderHook(() => useHeaderMenu());
    act(() => result.current.toggle('cart'));
    expect(result.current.isOpen('cart')).toBe(true);
    act(() => result.current.toggle('bell'));
    expect(result.current.isOpen('cart')).toBe(false);
    expect(result.current.isOpen('bell')).toBe(true);
    act(() => result.current.toggle('bell'));
    expect(result.current.menu).toBeNull();
  });

  it('closes when the user clicks outside the header container', async () => {
    function Host() {
      const { containerRef, toggle, isOpen } = useHeaderMenu();
      return (<div><div ref={containerRef}><button onClick={() => toggle('user')}>menu</button>{isOpen('user') && <span>open</span>}</div><button>outside</button></div>);
    }
    render(<Host />);
    await userEvent.click(screen.getByText('menu'));
    expect(screen.getByText('open')).toBeInTheDocument();
    await userEvent.click(screen.getByText('outside'));
    expect(screen.queryByText('open')).not.toBeInTheDocument();
  });
});
