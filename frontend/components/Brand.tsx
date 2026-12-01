
import { useId } from 'react';

export function BrandSymbol({
  size = 20,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  const id = useId().replace(/:/g, '');

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 947 761"
      fill="none"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={`${id}-green`}
          x1="0"
          y1="0"
          x2="947"
          y2="761"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#8BFF00" />
          <stop offset=".3" stopColor="#62E900" />
          <stop offset=".65" stopColor="#20C000" />
          <stop offset="1" stopColor="#00702A" />
        </linearGradient>

        <linearGradient
          id={`${id}-shade`}
          x1="0"
          y1="0"
          x2="947"
          y2="761"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#003F19" />
          <stop offset="1" stopColor="#005523" />
        </linearGradient>
      </defs>

      {/* Main ribbon silhouette */}
      <path
        d="M 50 111 L 36 131 L 16 171 L 6 203 L 0 240 L 0 275 L 6 311 L 15 338 L 34 375 L 53 401 L 81 429 L 124 458 L 161 474 L 210 485 L 263 486 L 290 482 L 292 484 L 293 507 L 299 505 L 394 414 L 395 407 L 301 324 L 294 324 L 292 326 L 292 379 L 288 383 L 250 388 L 219 387 L 180 377 L 158 366 L 136 350 L 123 337 L 111 321 L 101 302 L 95 284 L 92 264 L 92 242 L 95 223 L 112 184 L 127 163 L 144 146 L 168 128 L 185 119 L 232 103 L 260 100 L 295 101 L 343 113 L 367 127 L 396 158 L 411 184 L 417 200 L 423 228 L 423 535 L 429 584 L 444 630 L 469 672 L 500 705 L 529 726 L 549 737 L 580 749 L 629 759 L 683 759 L 716 754 L 742 747 L 791 727 L 842 693 L 881 655 L 910 614 L 935 559 L 945 513 L 946 472 L 939 426 L 925 386 L 897 338 L 868 305 L 823 269 L 782 248 L 744 236 L 709 230 L 661 230 L 659 228 L 659 210 L 656 206 L 652 206 L 548 288 L 548 295 L 653 381 L 659 379 L 659 328 L 662 325 L 701 324 L 717 326 L 742 333 L 764 343 L 788 359 L 814 387 L 832 419 L 842 450 L 844 491 L 840 517 L 834 535 L 813 573 L 781 607 L 743 632 L 700 647 L 666 651 L 642 651 L 612 647 L 591 641 L 567 623 L 543 593 L 530 569 L 523 550 L 515 511 L 514 223 L 512 190 L 503 150 L 490 119 L 468 85 L 444 60 L 401 30 L 383 21 L 352 10 L 326 4 L 293 0 L 264 0 L 238 3 L 188 15 L 137 37 L 96 65 Z"
        fill={`url(#${id}-green)`}
      />

      {/* Dark ribbon shading */}
      <path
        d="M 489 133 L 476 135 L 434 158 L 415 190 L 421 235 L 423 382 L 433 401 L 454 410 L 506 406 L 516 385 L 516 204 L 505 152 Z"
        fill={`url(#${id}-shade)`}
      />

      <path
        d="M 331 104 L 292 79 L 237 65 L 182 65 L 134 77 L 79 106 L 35 147 L 10 184 L 4 229 L 9 236 L 19 237 L 88 217 L 146 148 L 200 116 L 249 104 L 318 108 Z"
        fill={`url(#${id}-shade)`}
      />

      <path
        d="M 324 349 L 313 354 L 290 384 L 289 492 L 298 504 L 371 440 L 395 410 L 384 393 Z"
        fill={`url(#${id}-shade)`}
      />

      <path
        d="M 655 208 L 635 215 L 549 288 L 550 298 L 602 338 L 614 339 L 641 329 L 660 314 L 662 220 Z"
        fill={`url(#${id}-shade)`}
      />

      <path
        d="M 848 397 L 831 387 L 822 394 L 839 451 L 840 499 L 829 539 L 801 584 L 768 614 L 730 635 L 672 648 L 615 646 L 608 649 L 614 659 L 646 676 L 685 687 L 761 690 L 829 671 L 872 646 L 905 618 L 917 601 L 921 574 L 914 505 L 889 447 Z"
        fill={`url(#${id}-shade)`}
      />
    </svg>
  );
}

export function BrandMark({
  size = 'md',
  light = false,
}: {
  size?: 'sm' | 'md';
  light?: boolean;
}) {
  const box = size === 'sm' ? 'h-10 w-10' : 'h-12 w-12';
  const iconSize = size === 'sm' ? 36 : 44;

  return (
    <span className="inline-flex items-center gap-3">
      <span
        className={`inline-flex ${box} shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-green-100`}
      >
        <BrandSymbol size={iconSize} />
      </span>

      <span className="leading-tight">
        <span
          className={`block text-xl font-bold leading-tight ${
            light ? 'text-white' : 'text-gray-900'
          }`}
        >
          Pharma<span className="text-green-600">Cycle</span>
          <span className={light ? 'text-white' : 'text-gray-900'}>.AI</span>
        </span>

        <span
          className={`block text-[10px] leading-tight ${
            light ? 'text-green-100' : 'text-gray-400'
          }`}
        >
          Share. Save. Save Lives.
        </span>
      </span>
    </span>
  );
}
