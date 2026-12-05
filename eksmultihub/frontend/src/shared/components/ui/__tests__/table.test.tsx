import { render, screen } from '@testing-library/react';
import { Button } from '../button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../table';

describe('Table primitives', () => {
  it('render a semantic, labelled table', () => {
    render(
      <Table aria-label="Demo">
        <TableHeader><TableRow><TableHead scope="col">Name</TableHead></TableRow></TableHeader>
        <TableBody><TableRow><TableCell>Ada</TableCell></TableRow></TableBody>
      </Table>,
    );
    expect(screen.getByRole('table', { name: 'Demo' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Name' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Ada' })).toBeInTheDocument();
  });
});

describe('Button', () => {
  it('defaults to type="button" (never submits a surrounding form by accident) and maps variants to the theme classes', () => {
    render(<Button variant="primary">Save</Button>);
    const b = screen.getByRole('button', { name: 'Save' });
    expect(b).toHaveAttribute('type', 'button');
    expect(b).toHaveClass('btn-primary');
  });
});
