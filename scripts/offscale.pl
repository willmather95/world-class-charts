#!/usr/bin/env perl
# Off-scale check for dashboards (references/dashboard-audit.md).
# Usage: perl scripts/offscale.pl FILE...   (files only, not folders)
# Exit 0 = clean, 1 = off-scale values printed, 2 = no files, a folder or an unreadable path.
# Spacing must be 0/1/4/8/12/16/24/32/48 px. Font sizes must be 12/13/14/16/20/24/28/36/44 px.
# Reads CSS, JSX style objects, SVG attributes and Tailwind classes. rem counts as 16px.
# 1px hairlines and 2px borders, outlines and rings are borders, not spacing, and are not checked.
use strict; use warnings;
my %space = map { $_ => 1 } qw(0 1 4 8 12 16 24 32 48);
my %type  = map { $_ => 1 } qw(12 13 14 16 20 24 28 36 44);
my %tw    = map { $_ => 1 } qw(0 px 1 2 3 4 6 8 12);   # Tailwind steps for 0..48px
my %twtext_bad = map { $_ => 1 } qw(lg 3xl 5xl 6xl 7xl 8xl 9xl);  # 18, 30, 48+ px
my $n = 0;
sub hit { my ($f, $l, $what) = @_; print "$f:$l: $what\n"; $n++ }
sub px  { my ($v, $u) = @_; return (defined $u && $u eq 'rem') ? $v * 16 : $v }

@ARGV or do { print STDERR "offscale: give one or more files\n"; exit 2 };
for my $f (@ARGV) {
  if (-d $f) { print STDERR "offscale: $f is a folder; pass files (for example with find)\n"; exit 2 }
}

my $SP = qr/(?:padding|margin)(?:-?(?:top|right|bottom|left|inline|block|x|y)(?:-?(?:start|end))?)?|(?:row-?|column-?)?gap|inset|top|left|right|bottom/i;
my $TWSP = qr/-?(?:p|px|py|pt|pb|pl|pr|ps|pe|m|mx|my|mt|mb|ml|mr|ms|me|gap|gap-x|gap-y|space-x|space-y|inset|inset-x|inset-y|top|left|right|bottom)/;

for my $f (@ARGV) {
  open my $fh, '<', $f or do { print STDERR "offscale: cannot read $f: $!\n"; exit 2 };
  while (my $line = <$fh>) {
    # CSS and JSX spacing: `padding: 10px 12px`, `margin: 0 auto 13px`, `padding: 10`, `gap: "6px"`
    while ($line =~ /(?<![\w-])($SP)\s*:\s*["'`]?([^;"'`},]*)/g) {
      my $val = $2;
      if ($val =~ /^\s*(-?\d+(?:\.\d+)?)\s*$/) {          # JSX number = px
        my $v = abs($1); hit($f, $., "spacing ${v}px") unless $space{$v};
        next;
      }
      while ($val =~ /(-?\d+(?:\.\d+)?)(px|rem)\b/g) {
        my $v = abs(px($1, $2)); hit($f, $., "spacing ${v}px") unless $space{$v};
      }
    }
    # Font size: CSS `font-size: 11px`, `font-size: clamp(..)`, SVG `font-size="11"`, JSX `fontSize: 11`
    while ($line =~ /(?<![\w-])(?:font-size|fontSize)\s*[:=]\s*\{?\s*["'`]?([^;"'`}]*)/g) {
      my $val = $1;
      if ($val =~ /^\s*(\d+(?:\.\d+)?)\s*(?:,|$)/) {
        hit($f, $., "font-size $1px") unless $type{$1};
        next;
      }
      while ($val =~ /[?:]\s*(\d+(?:\.\d+)?)(?![\d.\w%])/g) {   # JSX choice: `size < 240 ? 17 : 20`
        hit($f, $., "font-size $1px") unless $type{$1};
      }
      while ($val =~ /(\d+(?:\.\d+)?)(px|rem)\b/g) {
        my $v = px($1, $2); hit($f, $., "font-size ${v}px") unless $type{$v};
      }
    }
    # CSS font shorthand: `font: 600 15px/20px Inter`
    while ($line =~ /(?<![\w-])font\s*:\s*[^;"}]*?(\d+(?:\.\d+)?)(px|rem)\b/g) {
      my $v = px($1, $2); hit($f, $., "font ${v}px") unless $type{$v};
    }
    # Tailwind spacing steps and arbitrary values: `gap-1.5`, `px-5`, `p-[18px]`, `mt-[0.75rem]`
    while ($line =~ /(?<![\w-])(?:[\w-]+:)*$TWSP-([0-9.]+|px)(?![\w.\/-])/g) {
      hit($f, $., "class step $1") unless $tw{$1};
    }
    while ($line =~ /(?<![\w-])(?:[\w-]+:)*$TWSP-\[(-?\d+(?:\.\d+)?)(px|rem)\]/g) {
      my $v = abs(px($1, $2)); hit($f, $., "class [${v}px]") unless $space{$v};
    }
    # Tailwind text sizes: `text-[15px]`, `text-[1.1rem]`, `text-lg`, `text-3xl`
    while ($line =~ /(?<![\w-])(?:[\w-]+:)*text-\[(\d+(?:\.\d+)?)(px|rem)\]/g) {
      my $v = px($1, $2); hit($f, $., "text-[${v}px]") unless $type{$v};
    }
    while ($line =~ /(?<![\w-])(?:[\w-]+:)*text-(\w+)(?![\w-])/g) {
      hit($f, $., "text-$1") if $twtext_bad{$1};
    }
  }
  close $fh;
}
print "off-scale: $n\n";
exit($n ? 1 : 0);
